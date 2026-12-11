import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeft, ChevronRight, CalendarDays, Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { formatBRL } from '@/lib/pricing'
import { MentorshipHorarios } from '@/types'

// ---------------------------------------------------------------------------
// CALENDÁRIO MENSAL DE RESERVA DE MENTORIA
// Substitui a antiga lista de horários: grade do mês com navegação entre
// meses. Dias com horário livre ficam VERDES (clicáveis); dias sem horário
// cinza/desabilitados; datas passadas bloqueadas; HOJE destacado. Clicar num
// dia verde mostra os horários livres daquele dia como botões verdes; ao
// escolher um, aparece o resumo (mentor, data, hora de Brasília, duração e
// valor — price/price_subscriber SEMPRE do servidor) e o botão "Reservar
// este horário", que segue o fluxo atual (reserva temporária 30 min →
// checkout iPag → link do Meet).
// ---------------------------------------------------------------------------

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const DIAS_SEMANA_PT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

const MESES_LIMITE = 6 // quantos meses à frente a navegação oferece

/* ---------- helpers de data (fuso de Brasília, UTC-3 fixo) ---------- */

/** Hoje em Brasília como "AAAA-MM-DD" (relógio SP = Date.now() + 3h em UTC). */
function hojeSp(): string {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10)
}

/** Mês atual de Brasília como "AAAA-MM". */
function mesAtualSp(): string {
  return hojeSp().slice(0, 7)
}

function somarMeses(mes: string, delta: number): string {
  const [ano, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(ano, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** "2026-01-15" → dia da semana (0=dom), independente do relógio local. */
function diaSemanaUtc(dateIso: string): number {
  const [ano, mes, dia] = dateIso.split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 1, dia, 12)).getUTCDay()
}

/** "2026-01" → número de dias do mês. */
function diasNoMes(mes: string): number {
  const [ano, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(ano, m, 0)).getUTCDate()
}

/** "2026-01-15" → "qui, 15 jan 2026" (legível, sem depender do relógio local). */
function formatarDiaLegivel(dateIso: string): string {
  const [ano, mes, dia] = dateIso.split('-').map(Number)
  if (!ano || !mes || !dia) return dateIso
  const wd = diaSemanaUtc(dateIso)
  return `${DIAS_SEMANA_PT[wd]}, ${String(dia).padStart(2, '0')} ${MESES_PT[mes - 1]
    .slice(0, 3)
    .toLowerCase()} ${ano}`
}

export interface SlotEscolhido {
  date: string // "AAAA-MM-DD" (Brasília)
  time: string // "HH:MM" (Brasília)
  price: number
  priceSubscriber?: number
}

interface Props {
  /** Horários livres do mês — payload de GET /backend/v1/mentorias/{id}/horarios. */
  horarios: MentorshipHorarios | null
  loading: boolean
  error: string | null
  /** Carrega o mês (AAAA-MM) — navegação entre meses. */
  fetchMes: (mes?: string) => void
  /** Pré-seleção vinda de retorno do login: "2025-12-03" | "19:00". */
  preSelecionado?: { date: string; slot: string } | null
  /** Prata/Ouro: exibe o valor com desconto (price_subscriber do servidor). */
  temDesconto: boolean
  /** Nome do mentor — vem da mentoria (detalhe já carregado pelo pai). */
  mentorNome?: string
  /** Chamado com o slot escolhido — segue o fluxo atual de reserva. Pode
   *  lançar; o calendário mostra loading no botão e toast de erro. */
  onReservar: (slot: SlotEscolhido) => void | Promise<void>
  /** Mudou (ex.: 409 de reserva) → refetch dos horários do mês exibido. */
  refetchKey?: number
}

export function CalendarioMentoria({
  horarios,
  loading,
  error,
  fetchMes,
  preSelecionado,
  temDesconto,
  mentorNome,
  onReservar,
  refetchKey = 0,
}: Props) {
  const [mesExibido, setMesExibido] = useState<string>(mesAtualSp())
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null)
  const [slotSelecionado, setSlotSelecionado] = useState<string | null>(null)

  const hoje = hojeSp()
  const limiteFuturo = somarMeses(mesAtualSp(), MESES_LIMITE)

  // Mapa dia → horários livres (payload do servidor, fuso de Brasília).
  const mapaDias = useMemo(() => {
    const map = new Map<string, string[]>()
    if (horarios) {
      for (const dia of horarios.days) map.set(dia.date, dia.slots)
    }
    return map
  }, [horarios])

  // Refetch quando a chave muda (ex.: 409 — "este horário acabou de ser reservado")
  useEffect(() => {
    if (refetchKey > 0) fetchMes(mesExibido)
    // fetchMes é estável (useCallback no chamador); mesExibido intencional:
    // recarrega o mês que está na tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refetchKey])

  // Prata/Ouro: preço com desconto — SEMPRE o valor do servidor (price_subscriber).
  const precoCheio = horarios?.price ?? 0
  const precoAssinante = horarios?.price_subscriber ?? 0
  const precoExibido = temDesconto ? precoAssinante : precoCheio

  const podeVoltar = mesExibido > mesAtualSp()
  const podeAvancar = mesExibido < limiteFuturo

  const navegarMes = (delta: number) => {
    const novo = somarMeses(mesExibido, delta)
    setMesExibido(novo)
    setDiaSelecionado(null)
    setSlotSelecionado(null)
    fetchMes(novo)
  }

  // Pré-seleção (retorno do login) só "cola" quando o dia está carregado.
  useEffect(() => {
    if (!preSelecionado || !horarios) return
    const dia = horarios.days.find(
      (d) => d.date === preSelecionado.date && d.slots.includes(preSelecionado.slot),
    )
    if (dia) {
      setMesExibido(dia.date.slice(0, 7))
      setDiaSelecionado(dia.date)
      setSlotSelecionado(preSelecionado.slot)
    }
    // Roda quando a pré-seleção ou o payload do mês chega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preSelecionado?.date, preSelecionado?.slot, horarios])

  const slotsDia = diaSelecionado ? (mapaDias.get(diaSelecionado) ?? []) : []
  const slotEscolhido =
    slotSelecionado && slotsDia.includes(slotSelecionado) ? slotSelecionado : null

  const escolherSlot = (slot: string) => {
    setSlotSelecionado(slot)
  }

  // Botão "Reservar este horário": loading enquanto o pai processa (abre o
  // checkout de reserva) e toast com a mensagem quando a chamada falha —
  // antes, falha era silenciosa e o botão ficava morto sem reação.
  const [reservando, setReservando] = useState(false)
  const { toast } = useToast()

  const reservar = async () => {
    if (!diaSelecionado || !slotEscolhido || !horarios || reservando) return
    setReservando(true)
    try {
      await onReservar({
        date: diaSelecionado,
        time: slotEscolhido,
        price: horarios.price,
        priceSubscriber: horarios.price_subscriber,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível iniciar a reserva',
        description: err?.message || 'Tente novamente em instantes.',
      })
    } finally {
      setReservando(false)
    }
  }

  /* ---------- grade do mês (semanas × 7 dias) ---------- */
  const semanas = useMemo(() => {
    const totalDias = diasNoMes(mesExibido)
    const primeiroDiaSem = diaSemanaUtc(`${mesExibido}-01`)
    const celulas: { date: string | null }[] = []
    for (let v = 0; v < primeiroDiaSem; v++) celulas.push({ date: null })
    for (let d = 1; d <= totalDias; d++) {
      celulas.push({ date: `${mesExibido}-${String(d).padStart(2, '0')}` })
    }
    const linhas: { date: string | null }[][] = []
    for (let i = 0; i < celulas.length; i += 7) linhas.push(celulas.slice(i, i + 7))
    return linhas
  }, [mesExibido])

  const temSlotsNoMes = horarios ? horarios.days.length > 0 : false

  return (
    <section className="mt-12 sm:mt-16" aria-label="Calendário de horários da mentoria">
      <div className="bg-white rounded-[28px] border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] p-4 sm:p-10">
        {/* Cabeçalho: título + investimento (price/price_subscriber do servidor) */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
          <div>
            <span className="label-overline">AGENDA</span>
            <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-[#1C1B18] mt-2">
              Horários disponíveis
            </h2>
            <p className="text-sm text-[#5F5A4F] mt-1.5">
              Sessão de {horarios?.session_minutes ?? 60} minutos · horário de Brasília · apenas
              datas futuras
            </p>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-xs uppercase tracking-wider text-[#7F7869] block font-bold">
              Investimento por sessão
            </span>
            {temDesconto ? (
              <div className="mt-1">
                <span className="block text-sm text-[#7F7869] line-through">
                  {formatBRL(precoCheio)}
                </span>
                <span className="flex items-center flex-wrap gap-2">
                  <span className="font-bold text-lg sm:text-xl text-[#173F33]">
                    {formatBRL(precoExibido)}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#173F33] bg-[#FDBE2D]/20 px-2 py-0.5 rounded-full">
                    desconto de assinante
                  </span>
                </span>
              </div>
            ) : (
              <div className="mt-1">
                <span className="font-bold text-lg sm:text-xl text-[#1C1B18]">
                  {precoCheio > 0 ? formatBRL(precoCheio) : '—'}
                </span>
                {precoCheio > 0 && (
                  <span className="block text-[11px] font-semibold text-[#7F7869]">
                    30% off para assinantes Prata/Ouro
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Navegação de mês — sem voltar para mês que já acabou */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <Button
            variant="outline"
            size="sm"
            className="rounded-full border-[#E4DED1] text-[#1C1B18] hover:bg-[#FAF8F3]"
            disabled={!podeVoltar || loading}
            onClick={() => navegarMes(-1)}
            aria-label="Mês anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-2 font-serif text-lg font-semibold text-[#1C1B18]">
            <CalendarDays className="w-5 h-5 text-[#173F33]" aria-hidden="true" />
            <span>
              {MESES_PT[Number(mesExibido.split('-')[1]) - 1]} {mesExibido.split('-')[0]}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="rounded-full border-[#E4DED1] text-[#1C1B18] hover:bg-[#FAF8F3]"
            disabled={!podeAvancar || loading}
            onClick={() => navegarMes(1)}
            aria-label="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

        {/* Grade mensal */}
        {loading ? (
          <div className="py-12 flex items-center justify-center text-[#5F5A4F] gap-2">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            <span>Carregando horários…</span>
          </div>
        ) : error ? (
          <div className="py-8 text-center text-sm text-[#B4472E]" role="alert">
            {error}
            <div className="mt-3">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full border-[#E4DED1] text-[#1C1B18] hover:bg-[#FAF8F3]"
                onClick={() => fetchMes(mesExibido)}
              >
                Tentar novamente
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
              {DIAS_SEMANA_PT.map((d) => (
                <div
                  key={d}
                  className="text-center text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#7F7869] py-1"
                  aria-hidden="true"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {semanas.map((linha, i) => (
                <div key={i} className="contents">
                  {linha.map((c, j) => {
                    if (!c.date) return <div key={`v-${i}-${j}`} aria-hidden="true" />
                    const slots = mapaDias.get(c.date) ?? []
                    const temSlot = slots.length > 0
                    const passado = c.date < hoje
                    const ehHoje = c.date === hoje
                    const habilitado = temSlot && !passado
                    const selecionado = diaSelecionado === c.date
                    const base =
                      'relative h-10 sm:h-12 rounded-xl text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F33]'
                    return (
                      <button
                        key={c.date}
                        type="button"
                        disabled={!habilitado}
                        aria-pressed={selecionado}
                        aria-label={`${formatarDiaLegivel(c.date)}${
                          temSlot
                            ? ` — ${slots.length} horário(s) livre(s)`
                            : ' — sem horário livre'
                        }`}
                        onClick={() => {
                          setDiaSelecionado(c.date)
                          setSlotSelecionado(null)
                        }}
                        className={cn(
                          base,
                          selecionado
                            ? 'bg-[#173F33] text-[#FAF8F3] border border-[#173F33]'
                            : habilitado
                              ? 'bg-[#E8F3EC] text-[#173F33] border border-[#CBE3D3] hover:bg-[#173F33] hover:text-[#FAF8F3]'
                              : 'bg-[#F3F1EA] text-[#B9B2A3] border border-[#EDEAE1] cursor-not-allowed',
                        )}
                      >
                        {Number(c.date.slice(-2))}
                        {ehHoje && (
                          <span
                            className="absolute bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#FDBE2D]"
                            aria-hidden="true"
                          />
                        )}
                        {ehHoje && <span className="sr-only"> (hoje)</span>}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>

            {/* Legenda */}
            <div className="flex flex-wrap items-center gap-4 mt-4 text-[11px] font-semibold text-[#7F7869]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded bg-[#E8F3EC] border border-[#CBE3D3]"
                  aria-hidden="true"
                />
                com horário livre
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded bg-[#F3F1EA] border border-[#EDEAE1]"
                  aria-hidden="true"
                />
                sem horário
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#FDBE2D]" aria-hidden="true" />
                hoje
              </span>
            </div>

            {!temSlotsNoMes && (
              <p className="text-sm text-[#5F5A4F] text-center py-6">
                Nenhum horário aberto para este mês. Fale com a equipe para novas datas.
              </p>
            )}

            {/* Horários livres do dia selecionado — botões verdes */}
            {diaSelecionado && slotsDia.length > 0 && (
              <div className="mt-6 pt-5 border-t border-[#E4DED1]">
                <h3 className="text-sm font-bold text-[#1C1B18] mb-3">
                  {formatarDiaLegivel(diaSelecionado)}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {slotsDia.map((slot) => {
                    const ativo = slotEscolhido === slot
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => escolherSlot(slot)}
                        aria-pressed={ativo}
                        className={
                          'px-4 py-2 rounded-full text-sm font-bold border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F33] ' +
                          (ativo
                            ? 'bg-[#173F33] border-[#173F33] text-[#FAF8F3]'
                            : 'bg-[#E8F3EC] border-[#CBE3D3] text-[#173F33] hover:bg-[#173F33] hover:text-[#FAF8F3]')
                        }
                      >
                        {slot}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Resumo do slot escolhido + botão de reserva (fluxo atual) */}
            {diaSelecionado && slotEscolhido && (
              <div className="mt-6 rounded-2xl border border-[#CBE3D3] bg-[#F7FBF8] p-4 sm:p-5">
                <h4 className="text-xs uppercase tracking-wider font-bold text-[#173F33] mb-3">
                  Resumo da sessão
                </h4>
                <dl className="text-sm text-[#1C1B18] space-y-1.5">
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#5F5A4F]">Mentor</dt>
                    <dd className="font-bold">{mentorNome || 'Mentor'}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#5F5A4F]">Data</dt>
                    <dd className="font-bold">{formatarDiaLegivel(diaSelecionado)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#5F5A4F]">Horário</dt>
                    <dd className="font-bold">
                      {slotEscolhido} (Brasília) · {horarios?.session_minutes ?? 60} min
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4 pt-2 border-t border-[#CBE3D3]">
                    <dt className="text-[#5F5A4F]">Valor</dt>
                    <dd>
                      {temDesconto ? (
                        <span className="flex items-center flex-wrap gap-2 justify-end">
                          <span className="text-[#7F7869] line-through text-xs">
                            {formatBRL(precoCheio)}
                          </span>
                          <span className="font-bold text-[#173F33]">
                            {formatBRL(precoAssinante)}
                          </span>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#173F33] bg-[#FDBE2D]/20 px-2 py-0.5 rounded-full">
                            desconto de assinante
                          </span>
                        </span>
                      ) : (
                        <span className="font-bold">{formatBRL(precoCheio)}</span>
                      )}
                    </dd>
                  </div>
                </dl>
                <Button
                  className="w-full sm:w-auto h-12 px-8 rounded-full font-bold bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none mt-4"
                  onClick={reservar}
                  disabled={reservando}
                  aria-busy={reservando}
                >
                  {reservando ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                      Abrindo reserva…
                    </>
                  ) : (
                    'Reservar este horário'
                  )}
                </Button>
              </div>
            )}

            {!slotEscolhido && diaSelecionado && (
              <p className="mt-4 text-sm text-[#7F7869]">Selecione um horário para reservar</p>
            )}
          </>
        )}
      </div>
    </section>
  )
}
