import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { CheckoutModal } from '@/components/CheckoutModal'
import { CalendarioMentoria } from '@/components/mentorias/CalendarioMentoria'
import { MentoriasListagem } from '@/components/mentorias/MentoriasListagem'
import { useMentorshipHorarios } from '@/hooks/use-mentorship-horarios'
import { getMentorships } from '@/services/mentorships'
import { Mentorship } from '@/types'
import { cn } from '@/lib/utils'
import { AlertCircle, ArrowRight, CalendarCheck, MonitorPlay, UserRoundCheck } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { useStudentAccess } from '@/hooks/use-student-access'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'

const safeFileUrl = (record: any, filename?: string): string => {
  if (!filename || !record) return ''
  try {
    return pb.files.getUrl(record, filename)
  } catch {
    return ''
  }
}

const PASSOS = [
  { icone: UserRoundCheck, titulo: 'Escolha o mentor' },
  { icone: CalendarCheck, titulo: 'Confirme o agendamento' },
  { icone: MonitorPlay, titulo: 'Participe da sessão' },
]

export default function Mentorias() {
  const [mentorships, setMentorships] = useState<Mentorship[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // MODO RESERVA (Parte 2B): estado do checkout de reserva de slot de mentoria
  const [reservaCheckout, setReservaCheckout] = useState<{
    mentorshipId: string
    date: string
    time: string
    price: number
    priceSubscriber?: number
    onConflict: () => void
  } | null>(null)
  const [checkoutReservaAberto, setCheckoutReservaAberto] = useState(false)
  // Incrementado quando a rota de reserva responde 409 — o calendário recarrega
  // os horários do mês (useMentorshipHorarios) para refletir o slot tomado.
  const [horariosRefetchKey, setHorariosRefetchKey] = useState(0)
  // Desconto de 30% só para Prata/Ouro; a cobrança real continua no servidor (v0.0.350)
  const { hasMentorshipDiscount } = useStudentAccess()
  const showMentorshipDiscount = hasMentorshipDiscount()

  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { toast } = useToast()
  const mentorshipId = searchParams.get('mentoria')
  const slotRetorno = searchParams.get('slot') || ''
  const dataRetorno = searchParams.get('data') || ''

  const detalhe = mentorships.find((m) => m.id === mentorshipId) || null
  const aberto = !!detalhe

  // Horários da mentoria em detalhe — rota pública /backend/v1/mentorias/{id}/
  // horarios; price/price_subscriber vêm do servidor, nunca recalculados aqui.
  const {
    horarios,
    loading: loadingHorarios,
    error: erroHorarios,
    fetchMes,
  } = useMentorshipHorarios(detalhe?.id || null)

  // Seletor de mentor: com MAIS DE UM mentor ativo no catálogo, cards com
  // foto, nome e temas aparecem antes do calendário; com um só, direto.
  const [mentorFiltro, setMentorFiltro] = useState<string | null>(null)
  const mentoresCatalogo = useMemo(() => {
    const map = new Map<
      string,
      { nome: string; foto?: string; temas: string; mentoria: Mentorship }
    >()
    for (const m of mentorships) {
      const nome = (m.mentor_name || '').trim()
      if (!nome || map.has(nome)) continue
      map.set(nome, {
        nome,
        foto: m.mentor_photo || undefined,
        temas: m.expand?.mentor?.topics || m.title,
        mentoria: m,
      })
    }
    return Array.from(map.values())
  }, [mentorships])
  const mentorshipsVisiveis = mentorFiltro
    ? mentorships.filter((m) => (m.mentor_name || '').trim() === mentorFiltro)
    : mentorships

  // Abre/fecha a visão de detalhe da mentoria (query ?mentoria=id), sem perder
  // a página/scroll de onde veio.
  const abrirDetalhe = useCallback(
    (id: string) => {
      const params = new URLSearchParams(searchParams)
      params.set('mentoria', id)
      setSearchParams(params, { replace: false })
    },
    [searchParams, setSearchParams],
  )
  const fecharDetalhe = useCallback(() => {
    const params = new URLSearchParams(searchParams)
    params.delete('mentoria')
    params.delete('slot')
    params.delete('data')
    setSearchParams(params, { replace: false })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    let vivo = true
    document.title = 'Mentorias | Educação SST'
    const loadData = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await getMentorships()
        if (!vivo) return
        // Registros de teste ("QA", "TESTE", "[TESTE]") não aparecem na listagem pública.
        const isTeste = (t?: string) => /(\bqa\b|\bteste\b|\[teste\])/i.test(t || '')
        // Só mentorias ATIVAS (campo active, migração 0163) na listagem pública.
        setMentorships(res.filter((m) => (m as any).active !== false && !isTeste(m.title)))
      } catch {
        if (vivo) setError('Não foi possível carregar as mentorias. Tente novamente mais tarde.')
      } finally {
        if (vivo) setLoading(false)
      }
    }
    loadData()
    return () => {
      vivo = false
    }
  }, [])

  // PARTE 2B: modo reserva do CheckoutModal — o POST /backend/v1/mentorias/reservar
  // com {mentorship_id, date, time} acontece no submit do pagamento (Pix/cartão),
  // com slot e preço resolvidos no servidor. O preço exibido vem da rota pública
  // de horários (price / price_subscriber), nunca recalculado aqui no cliente.
  const reservarHorario = (
    mentorshipIdReserva: string,
    date: string,
    slot: string,
    price?: number,
    priceSubscriber?: number,
  ) => {
    setReservaCheckout({
      mentorshipId: mentorshipIdReserva,
      date,
      time: slot,
      price: price ?? 0,
      priceSubscriber,
      onConflict: () => {
        setReservaCheckout(null)
        setCheckoutReservaAberto(false)
        toast({
          title: 'Horário indisponível',
          description: 'Este horário acabou de ser reservado. Escolha outro.',
          variant: 'destructive',
        })
        setHorariosRefetchKey((k) => k + 1)
      },
    })
    setCheckoutReservaAberto(true)
  }

  // Botão "Reservar este horário" sem login: leva ao login/cadastro guardando o
  // retorno para a MESMA mentoria com o MESMO horário pré-selecionado.
  const irParaLoginComRetorno = (mentorshipIdReserva: string, date: string, slot: string) => {
    const retorno =
      `/mentorias?mentoria=${encodeURIComponent(mentorshipIdReserva)}` +
      `&data=${encodeURIComponent(date)}&slot=${encodeURIComponent(slot)}`
    navigate(`/login?redirect=${encodeURIComponent(retorno)}`)
  }

  const aoReservar = useCallback(
    (id: string, date: string, slot: string, price?: number, priceSubscriber?: number) => {
      if (!user) {
        irParaLoginComRetorno(id, date, slot)
        return
      }
      reservarHorario(id, date, slot, price, priceSubscriber)
    },
    // irParaLoginComRetorno/reservarHorario são estáveis o bastante para o fluxo
    [user, navigate],
  )

  // Checkout de RESERVA de slot (Parte 2B): price/price_subscriber vêm da rota
  // pública de horários — calculados no servidor, nunca no cliente. Renderizado
  // em AMBAS as visões (detalhe e listagem): ficava só na listagem e, na visão
  // de detalhe (onde está o calendário), clicar em "Reservar este horário"
  // mudava o estado sem abrir nada — nenhuma requisição, nenhum erro (v0.0.465).
  const checkoutReservaNode = reservaCheckout ? (
    <CheckoutModal
      isOpen={checkoutReservaAberto}
      setIsOpen={setCheckoutReservaAberto}
      itemTitle={detalhe?.title || 'Mentoria'}
      price={
        showMentorshipDiscount
          ? (reservaCheckout.priceSubscriber ?? reservaCheckout.price)
          : reservaCheckout.price
      }
      mentorshipId={undefined}
      reservaMentoria={{
        mentorshipId: reservaCheckout.mentorshipId,
        date: reservaCheckout.date,
        time: reservaCheckout.time,
        price: showMentorshipDiscount
          ? (reservaCheckout.priceSubscriber ?? reservaCheckout.price)
          : reservaCheckout.price,
        priceSubscriber: reservaCheckout.priceSubscriber,
        onConflict: reservaCheckout.onConflict,
      }}
      onPaid={() => setHorariosRefetchKey((k) => k + 1)}
    />
  ) : null

  if (loading)
    return (
      <div className="min-h-dvh bg-[#FAF8F3] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-[#1C1B18]/20 border-t-[#FDBE2D] rounded-full animate-spin motion-reduce:animate-none" />
      </div>
    )

  if (error)
    return (
      <div className="min-h-dvh bg-[#FAF8F3] flex items-center justify-center px-4">
        <div className="text-center max-w-md bg-white rounded-[28px] p-8 border border-[#E4DED1] shadow-sm">
          <AlertCircle className="w-12 h-12 text-[#B4472E] mx-auto mb-4" aria-hidden="true" />
          <p className="text-[#5F5A4F] mb-6">{error}</p>
          <Button
            onClick={() => window.location.reload()}
            className="rounded-full bg-[#1C1B18] text-[#FAF8F3] hover:bg-[#1C1B18]/90 font-bold px-6"
          >
            Tentar novamente
          </Button>
        </div>
      </div>
    )

  const preSelecionado =
    aberto && dataRetorno && slotRetorno ? { date: dataRetorno, slot: slotRetorno } : null

  if (aberto && detalhe) {
    return (
      <div className="min-h-dvh bg-[#FAF8F3] text-[#1C1B18] pb-24">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          {/* Caminho de volta para a listagem — preserva o histórico de navegação */}
          <div className="pt-6 sm:pt-8">
            <button
              type="button"
              onClick={fecharDetalhe}
              className="text-sm font-bold text-[#173F33] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F33]"
            >
              ← Todas as mentorias
            </button>
          </div>

          {/* Cabeçalho do detalhe da mentoria */}
          <section className="mt-4 sm:mt-6">
            <div className="bg-white rounded-[28px] border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] overflow-hidden">
              <div className="grid md:grid-cols-2">
                {detalhe.mentor_photo ? (
                  <div className="aspect-[16/9] md:aspect-auto md:min-h-[280px] overflow-hidden bg-[#FAF8F3]">
                    <img
                      src={safeFileUrl(detalhe, detalhe.mentor_photo)}
                      alt={detalhe.mentor_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="aspect-[16/9] md:aspect-auto md:min-h-[280px] bg-[#173F33] flex items-center justify-center text-[#FAF8F3]">
                    <UserRoundCheck className="w-12 h-12 text-[#FDBE2D]" aria-hidden="true" />
                  </div>
                )}
                <div className="p-6 sm:p-10">
                  <span className="label-overline">MENTORIA</span>
                  <h1 className="text-2xl sm:text-4xl font-serif font-semibold text-[#1C1B18] mt-2">
                    {detalhe.title}
                  </h1>
                  {detalhe.mentor_name && (
                    <p className="text-sm text-[#7F7869] mt-2 font-bold uppercase tracking-wider">
                      Com {detalhe.mentor_name}
                    </p>
                  )}
                  <p className="text-base sm:text-lg text-[#5F5A4F] leading-relaxed mt-4 max-w-3xl whitespace-pre-line">
                    {detalhe.description}
                  </p>
                  {detalhe.mentor_bio && (
                    <p className="text-sm text-[#5F5A4F] leading-relaxed mt-4 max-w-3xl">
                      {detalhe.mentor_bio.replace(/<[^>]*>/g, '')}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Calendário mensal de reserva (substitui a lista de horários) */}
          <CalendarioMentoria
            horarios={horarios}
            loading={loadingHorarios}
            error={erroHorarios}
            fetchMes={fetchMes}
            preSelecionado={preSelecionado}
            temDesconto={showMentorshipDiscount}
            mentorNome={detalhe.mentor_name}
            onReservar={(slot) =>
              aoReservar(detalhe.id, slot.date, slot.time, slot.price, slot.priceSubscriber)
            }
            refetchKey={horariosRefetchKey}
          />
        </div>
        {checkoutReservaNode}
      </div>
    )
  }

  // LISTAGEM: cabeçalho compacto + cards no topo + faixa fina de 3 passos
  return (
    <div className="min-h-dvh bg-[#FAF8F3] text-[#1C1B18] pb-24">
      {/* Cabeçalho compacto */}
      <section className="bg-background border-b border-border">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-6">
          <span className="label-overline">Acompanhamento Exclusivo</span>
          <h1 className="title-h2-fluid font-serif font-semibold text-foreground tracking-tight text-balance mt-2">
            Mentorias
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-2xl mt-2">
            Sessões individuais com especialistas em SST para acelerar sua trajetória profissional.
          </p>
        </div>
      </section>

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        {/* Cards — logo no início da página, sem rolar */}
        <section className="mt-6 sm:mt-8">
          {mentorFiltro && (
            <button
              type="button"
              onClick={() => setMentorFiltro(null)}
              className="mb-4 text-sm font-bold text-[#173F33] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F33]"
            >
              ← Todos os mentores
            </button>
          )}
          <MentoriasListagem
            mentorships={mentorshipsVisiveis}
            temDesconto={showMentorshipDiscount}
            onAbrir={abrirDetalhe}
          />
        </section>

        {/* Seletor de mentor — só quando há mais de um mentor no catálogo */}
        {mentoresCatalogo.length > 1 && (
          <section className="mt-10 sm:mt-14">
            <h2 className="text-xl sm:text-2xl font-serif font-semibold text-[#1C1B18] mb-6">
              Escolha o seu mentor
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {mentoresCatalogo.map((mt) => {
                const ativo = mentorFiltro === mt.nome
                return (
                  <button
                    key={mt.nome}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setMentorFiltro(ativo ? null : mt.nome)}
                    className={cn(
                      'text-left bg-white rounded-[28px] overflow-hidden border shadow-[0_8px_24px_rgba(28,27,24,0.04)] transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F33]',
                      ativo
                        ? 'border-[#173F33] ring-2 ring-[#173F33]'
                        : 'border-[#E4DED1] hover:border-[#173F33]',
                    )}
                  >
                    {mt.foto ? (
                      <div className="aspect-[4/3] overflow-hidden bg-[#FAF8F3]">
                        <img
                          src={safeFileUrl(mt.mentoria, mt.foto)}
                          alt={mt.nome}
                          width={640}
                          height={480}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="aspect-[4/3] bg-[#173F33] flex items-center justify-center text-[#FAF8F3]">
                        <UserRoundCheck className="w-12 h-12 text-[#FDBE2D]" aria-hidden="true" />
                      </div>
                    )}
                    <div className="p-5">
                      <h3 className="text-lg font-serif font-semibold text-[#1C1B18]">{mt.nome}</h3>
                      <p className="text-xs uppercase tracking-wider text-[#173F33] font-bold mt-1">
                        {mt.temas}
                      </p>
                      <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-[#173F33]">
                        {ativo ? 'Selecionado' : 'Ver horários'}
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )}

        {/* Faixa fina: como funciona, em 3 passos curtos */}
        <section
          aria-label="Como funciona a mentoria"
          className="mt-10 sm:mt-12 bg-[#173F33] rounded-[20px] px-5 py-4 sm:px-8 sm:py-5"
        >
          <ol className="flex flex-col sm:flex-row items-start sm:items-center justify-center gap-3 sm:gap-8">
            {PASSOS.map((p, i) => (
              <li key={p.titulo} className="flex items-center gap-2.5 text-[#FAF8F3]">
                <span
                  className="w-7 h-7 rounded-full bg-[#FDBE2D] text-[#1C1B18] flex items-center justify-center text-xs font-bold shrink-0"
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <p.icone className="w-4 h-4 text-[#FDBE2D]" aria-hidden="true" />
                <span className="text-xs sm:text-sm font-semibold">{p.titulo}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {/* Checkout de RESERVA de slot (Parte 2B) — renderizado também aqui,
          para o caso raro de reserva aberta direto da listagem. */}
      {checkoutReservaNode}
    </div>
  )
}
