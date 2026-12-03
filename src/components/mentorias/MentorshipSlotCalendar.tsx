import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeft, ChevronRight, CalendarDays, Loader2 } from 'lucide-react'
import { MentorshipHorarios, MentorshipHorariosDia } from '@/types'
import { formatBRL } from '@/lib/pricing'
import { useAuth } from '@/hooks/use-auth'
import { useMentorshipHorarios } from '@/hooks/use-mentorship-horarios'

// ---------------------------------------------------------------------------
// CALENDÁRIO PÚBLICO DE SLOTS DE MENTORIA (Parte 2A)
// Mostra os horários livres que o admin abriu, agrupados por dia (fuso de SP,
// já filtrado pela rota pública: sem passado, sem < 24h, sem reservado/em
// pagamento). Preço cheio para o visitante; Prata/Ouro logados veem o preço
// com 30% de desconto (price_subscriber calculado no servidor).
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

/** "2025-12-03" → "qua, 03 dez 2025" (fuso SP, sem depender do relógio local). */
function formatarDiaLegivel(dateIso: string): string {
  const [ano, mes, dia] = dateIso.split('-').map(Number)
  if (!ano || !mes || !dia) return dateIso
  // 2025-12-03T12:00:00Z cai no mesmo dia da semana em qualquer fuso ocidental;
  // meio-dia evita troca de dia por fuso.
  const wd = new Date(Date.UTC(ano, mes - 1, dia, 12, 0, 0)).getUTCDay()
  return `${DIAS_SEMANA_PT[wd]}, ${String(dia).padStart(2, '0')} ${MESES_PT[mes - 1]
    .slice(0, 3)
    .toLowerCase()} ${ano}`
}

/** Mês atual de São Paulo como "AAAA-MM" (fuso fixo UTC-3). */
function mesAtualSp(): string {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 7)
}

function somarMeses(mes: string, delta: number): string {
  const [ano, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(ano, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

interface MentorshipSlotCalendarProps {
  mentorshipId: string
  /** Preço cheio da mentoria (fallback até a rota responder). */
  precoCheio: number
  /** Pré-seleção vinda de retorno do login: "2025-12-03" | "19:00". */
  preSelecionado?: { date: string; slot: string } | null
  /** Reserva em si é a Parte 2B — chamada só com usuário logado. */
  onReservar: (
    mentorshipId: string,
    date: string,
    slot: string,
    price?: number,
    priceSubscriber?: number,
  ) => void
  /** Mudou (ex.: 409 de reserva) → refetch dos horários do mês exibido. */
  refetchKey?: number
}

export function MentorshipSlotCalendar({
  mentorshipId,
  precoCheio,
  preSelecionado,
  onReservar,
  refetchKey = 0,
}: MentorshipSlotCalendarProps) {
  const { user } = useAuth()
  const { horarios, loading, error, fetchMes } = useMentorshipHorarios(mentorshipId)

  // Refetch quando a chave muda (ex.: 409 — "este horário acabou de ser reservado")
  useEffect(() => {
    if (refetchKey > 0) fetchMes()
    // fetchMes é estável (useCallback) e muda só com mentorshipId
  }, [refetchKey, fetchMes])

  const mesExibido = horarios?.mes || mesAtualSp()
  const limiteFuturo = useMemo(
    () => somarMeses(mesAtualSp(), MESES_LIMITE),
    // mesAtualSp() muda no máximo uma vez por mês; computa só no mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Prata/Ouro logados: preço com o desconto de 30% (payload do servidor).
  const temDesconto = !!user && (user.plan_tier === 'prata' || user.plan_tier === 'ouro')
  const precoCheioPayload = horarios ? horarios.price : precoCheio
  const precoExibido = temDesconto
    ? (horarios?.price_subscriber ?? Math.round(precoCheioPayload * 0.7 * 100) / 100)
    : precoCheioPayload

  const podeVoltar = mesExibido > mesAtualSp()
  const podeAvancar = mesExibido < limiteFuturo

  // Pré-seleção (retorno do login) só "cola" quando o dia está carregado.
  const diaPreSelecionado = useMemo(() => {
    if (!preSelecionado || !horarios) return null
    const existe = horarios.days.some(
      (d) => d.date === preSelecionado.date && d.slots.includes(preSelecionado.slot),
    )
    return existe ? preSelecionado : null
  }, [preSelecionado, horarios])

  const [selecionado, setSelecionado] = useState<{ date: string; slot: string } | null>(null)
  const efetivo = diaPreSelecionado ?? selecionado

  const handleSelect = (dia: MentorshipHorariosDia, slot: string) => {
    setSelecionado({ date: dia.date, slot })
  }

  const handleReservar = () => {
    if (!efetivo) return
    // Preço do payload do servidor (price / price_subscriber) — nunca recalculado aqui
    const precoServidor = temDesconto
      ? (horarios?.price_subscriber ?? precoCheioPayload)
      : precoCheioPayload
    onReservar(mentorshipId, efetivo.date, efetivo.slot, precoServidor, horarios?.price_subscriber)
  }

  return (
    <section className="mt-12 sm:mt-16" aria-label="Calendário de horários da mentoria">
      <div className="bg-white rounded-[28px] border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] p-6 sm:p-10">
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
                  {formatBRL(precoCheioPayload)}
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
                  {formatBRL(precoExibido)}
                </span>
                {precoCheioPayload > 0 && (
                  <span className="block text-[11px] font-semibold text-[#7F7869]">
                    30% off para assinantes Prata/Ouro
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Navegação de mês — sem voltar para mês que já acabou */}
        <div className="flex items-center justify-between gap-3 mb-6">
          <Button
            variant="outline"
            size="sm"
            className="rounded-full border-[#E4DED1] text-[#1C1B18] hover:bg-[#FAF8F3]"
            disabled={!podeVoltar || loading}
            onClick={() => fetchMes(somarMeses(mesExibido, -1))}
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
            onClick={() => fetchMes(somarMeses(mesExibido, 1))}
            aria-label="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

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
        ) : !horarios || horarios.days.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#5F5A4F]">
            Nenhum horário aberto para este mês. Fale com a equipe para novas datas.
          </div>
        ) : (
          <div className="space-y-5">
            {horarios.days.map((dia) => (
              <div key={dia.date}>
                <h3 className="text-sm font-bold text-[#1C1B18] mb-2">
                  {formatarDiaLegivel(dia.date)}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {dia.slots.map((slot) => {
                    const ativo = efetivo?.date === dia.date && efetivo?.slot === slot
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleSelect(dia, slot)}
                        aria-pressed={ativo}
                        className={
                          'px-4 py-2 rounded-full text-sm font-bold border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F33] ' +
                          (ativo
                            ? 'bg-[#173F33] border-[#173F33] text-[#FAF8F3]'
                            : 'bg-[#FAF8F3] border-[#E4DED1] text-[#1C1B18] hover:border-[#173F33]')
                        }
                      >
                        {slot}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Reserva (Parte 2B): o clique só chega aqui com o usuário logado. */}
        <div className="mt-8 pt-6 border-t border-[#E4DED1]">
          <Button
            className="w-full sm:w-auto h-12 px-8 rounded-full font-bold bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none"
            disabled={!efetivo}
            onClick={handleReservar}
          >
            {efetivo
              ? `Reservar este horário — ${formatarDiaLegivel(efetivo.date)} às ${efetivo.slot}`
              : 'Selecione um horário para reservar'}
          </Button>
        </div>
      </div>
    </section>
  )
}
