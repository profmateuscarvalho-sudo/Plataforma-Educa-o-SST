import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { CheckoutModal } from '@/components/CheckoutModal'
import { PageHeader } from '@/components/PageHeader'
import { WaitlistModal } from '@/components/WaitlistModal'
import { CalendarioMentoria } from '@/components/mentorias/CalendarioMentoria'
import { useMentorshipHorarios } from '@/hooks/use-mentorship-horarios'
import { cn } from '@/lib/utils'
import { getMentorships } from '@/services/mentorships'
import { getMentors } from '@/services/mentors'
import { Mentorship, Mentor } from '@/types'
import { Star, AlertCircle, Users, ArrowRight } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { stripHtml } from '@/lib/utils'
import { mentorshipDiscountedPrice } from '@/lib/plan-access'
import { formatBRL } from '@/lib/pricing'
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

export default function Mentorias() {
  const [mentorships, setMentorships] = useState<Mentorship[]>([])
  const [mentors, setMentors] = useState<Mentor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
  const [selectedMentorship, setSelectedMentorship] = useState<Mentorship | null>(null)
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
  const [waitlistOpen, setWaitlistOpen] = useState(false)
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
    const loadData = async () => {
      setLoading(true)
      setError(null)
      try {
        const [msRes, mtsRes] = await Promise.allSettled([getMentorships(), getMentors()])
        // Registros de teste ("QA", "TESTE", "[TESTE]") não aparecem na listagem pública.
        const isTeste = (t?: string) => /(\bqa\b|\bteste\b|\[teste\])/i.test(t || '')
        if (msRes.status === 'fulfilled')
          setMentorships(msRes.value.filter((m) => !isTeste(m.title)))
        if (mtsRes.status === 'fulfilled') setMentors(mtsRes.value.filter((x) => !isTeste(x.name)))
        if (msRes.status === 'rejected' && mtsRes.status === 'rejected')
          setError('Não foi possível carregar as mentorias. Tente novamente mais tarde.')
      } catch {
        setError('Não foi possível carregar as mentorias. Tente novamente mais tarde.')
      } finally {
        setLoading(false)
      }
    }
    loadData()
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

  if (loading)
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-[#1C1B18]/20 border-t-[#FDBE2D] rounded-full animate-spin" />
      </div>
    )

  if (error)
    return (
      <div className="min-h-screen bg-[#FAF8F3] flex items-center justify-center px-4">
        <div className="text-center max-w-md bg-white rounded-[28px] p-8 border border-[#E4DED1] shadow-sm">
          <AlertCircle className="w-12 h-12 text-[#B4472E] mx-auto mb-4" />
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

  const hasMentorsOrMentorships = mentorships.length > 0 || mentors.length > 0

  const preSelecionado =
    aberto && dataRetorno && slotRetorno ? { date: dataRetorno, slot: slotRetorno } : null

  if (aberto && detalhe) {
    return (
      <div className="min-h-screen bg-[#FAF8F3] text-[#1C1B18] pb-24">
        <div className="max-w-[1200px] mx-auto px-6">
          {/* Caminho de volta para a listagem — preserva o histórico de navegação */}
          <div className="pt-8">
            <button
              type="button"
              onClick={fecharDetalhe}
              className="text-sm font-bold text-[#173F33] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#173F33]"
            >
              ← Todas as mentorias
            </button>
          </div>

          {/* Cabeçalho do detalhe da mentoria */}
          <section className="mt-6 sm:mt-8">
            <div className="bg-white rounded-[28px] border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] overflow-hidden">
              {detalhe.mentor_photo ? (
                <div className="aspect-[16/7] overflow-hidden bg-[#FAF8F3]">
                  <img
                    src={safeFileUrl(detalhe, detalhe.mentor_photo)}
                    alt={detalhe.mentor_name}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="aspect-[16/7] bg-[#173F33] flex items-center justify-center text-[#FAF8F3]">
                  <Users className="w-12 h-12 text-[#FDBE2D]" />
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
                    {stripHtml(detalhe.mentor_bio)}
                  </p>
                )}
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
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#FAF8F3] text-[#1C1B18] pb-24">
      <PageHeader
        badge="Acompanhamento Exclusivo"
        title="Mentorias"
        description="Acelere sua trajetória profissional com o direcionamento de especialistas da área de Segurança e Saúde no Trabalho."
      />

      <div className="max-w-[1200px] mx-auto px-6">
        {/* Bloco 1: O que é Mentoria? (Cartão 28px) */}
        <section className="mt-12 sm:mt-16">
          <div className="bg-white rounded-[28px] border border-[#E4DED1] p-8 sm:p-12 shadow-[0_8px_24px_rgba(28,27,24,0.04)]">
            <span className="label-overline">DESENVOLVIMENTO PROFISSIONAL</span>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-serif font-semibold text-[#1C1B18] mt-2 mb-6">
              O que é Mentoria?
            </h2>
            <p className="text-base sm:text-lg text-[#5F5A4F] leading-relaxed max-w-3xl font-normal">
              Mentoria é um processo de desenvolvimento profissional onde um especialista experiente
              compartilha conhecimentos, experiências e orientações para ajudar você a crescer na
              carreira. Na área de SST, ter um mentor pode fazer a diferença entre estagnar e
              alcançar novos patamares profissionais.
            </p>
          </div>
        </section>

        {/* Bloco 2: Como Funciona (Três cartões numerados 01, 02, 03 em Playfair itálico) */}
        <section className="mt-12 sm:mt-16">
          <div className="text-center mb-10 sm:mb-12">
            <span className="label-overline">PASSO A PASSO</span>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-serif font-semibold text-[#1C1B18] mt-2">
              Como Funciona
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
            {[
              {
                num: '01',
                title: 'Escolha o Mentor',
                desc: 'Selecione o especialista que mais se alinha com seus desafios e objetivos profissionais.',
              },
              {
                num: '02',
                title: 'Confirme o Agendamento',
                desc: 'Após a confirmação, você recebe o acesso ao calendário exclusivo com os horários disponíveis.',
              },
              {
                num: '03',
                title: 'Participe da Sessão',
                desc: 'Encontro individual e prático para sanar dúvidas, revisar processos e traçar planos de ação.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="bg-white rounded-[28px] p-8 border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] flex flex-col justify-between"
              >
                <div>
                  <div className="font-serif italic text-4xl sm:text-5xl font-semibold text-[#173F33] mb-4">
                    {step.num}
                  </div>
                  <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1B18] mb-3">
                    {step.title}
                  </h3>
                  <p className="text-sm sm:text-base text-[#5F5A4F] leading-relaxed">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Bloco 3: Nossos Mentores / Estado Vazio com Lista de Espera */}
        <section className="mt-16 sm:mt-20">
          <div className="text-center mb-10 sm:mb-12">
            <span className="label-overline">CORPO DOCENTE & ESPECIALISTAS</span>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-serif font-semibold text-[#1C1B18] mt-2">
              Nossos Mentores
            </h2>
          </div>

          {!hasMentorsOrMentorships ? (
            /* Sem mentores cadastrados: Bloco com texto verbatim do usuário e botão pílula */
            <div className="max-w-2xl mx-auto bg-white rounded-[28px] p-8 sm:p-14 text-center border border-[#E4DED1] shadow-[0_16px_36px_rgba(28,27,24,0.06)] animate-fade-in-up">
              <div className="w-16 h-16 mx-auto rounded-full bg-[#FAF8F3] border border-[#E4DED1] flex items-center justify-center text-[#173F33] mb-6">
                <Users className="w-8 h-8" />
              </div>

              <h3 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1B18] mb-4">
                Os mentores serão anunciados em breve.
              </h3>

              <p className="text-base sm:text-lg text-[#5F5A4F] leading-relaxed mb-8 max-w-lg mx-auto font-normal">
                Estamos selecionando os profissionais mais referenciados do mercado de Segurança e
                Saúde no Trabalho para compor o time de mentoria.
              </p>

              <Button
                size="lg"
                className="h-12 px-8 rounded-full font-bold bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none text-base"
                onClick={() => setWaitlistOpen(true)}
              >
                Avise-me quando abrir
              </Button>
            </div>
          ) : (
            <div className="space-y-12">
              {/* Seletor de mentor — só quando há mais de um mentor no catálogo */}
              {mentoresCatalogo.length > 1 && (
                <div>
                  <h3 className="text-xl sm:text-2xl font-serif font-semibold text-[#1C1B18] mb-6">
                    Escolha o seu mentor
                  </h3>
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
                              <Users className="w-12 h-12 text-[#FDBE2D]" aria-hidden="true" />
                            </div>
                          )}
                          <div className="p-5">
                            <h4 className="text-lg font-serif font-semibold text-[#1C1B18]">
                              {mt.nome}
                            </h4>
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
                </div>
              )}

              {/* Mentorias com vagas abertas (filtradas pelo mentor escolhido) */}
              {mentorshipsVisiveis.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {mentorshipsVisiveis.map((m) => (
                    <div
                      key={m.id}
                      className="bg-white rounded-[28px] overflow-hidden border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] flex flex-col hover:shadow-lg transition-all duration-300 group"
                    >
                      {m.mentor_photo ? (
                        <div className="aspect-[4/3] overflow-hidden bg-[#FAF8F3]">
                          <img
                            src={safeFileUrl(m, m.mentor_photo)}
                            alt={m.mentor_name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        </div>
                      ) : (
                        <div className="aspect-[4/3] bg-[#173F33] flex items-center justify-center text-[#FAF8F3]">
                          <Users className="w-12 h-12 text-[#FDBE2D]" />
                        </div>
                      )}

                      <div className="p-6 sm:p-7 flex flex-col flex-grow justify-between space-y-4">
                        <div className="space-y-2">
                          <span className="text-xs uppercase tracking-wider text-[#7F7869] font-bold block">
                            Com {m.mentor_name}
                          </span>
                          <h3 className="text-xl sm:text-2xl font-serif font-semibold text-[#1C1B18] leading-tight group-hover:text-[#173F33] transition-colors">
                            {m.title}
                          </h3>
                          <p className="text-sm text-[#5F5A4F] line-clamp-3 leading-relaxed">
                            {m.description}
                          </p>
                          {m.mentor_bio && (
                            <p className="text-xs text-[#7F7869] line-clamp-2 pt-1">
                              {stripHtml(m.mentor_bio)}
                            </p>
                          )}
                        </div>

                        <div className="pt-4 border-t border-[#E4DED1] flex items-center justify-between gap-3">
                          <div>
                            <span className="text-xs uppercase tracking-wider text-[#7F7869] block font-bold">
                              Investimento
                            </span>
                            {showMentorshipDiscount && m.price > 0 ? (
                              <div className="flex flex-col">
                                <span className="text-sm text-[#7F7869] line-through">
                                  {new Intl.NumberFormat('pt-BR', {
                                    style: 'currency',
                                    currency: 'BRL',
                                  }).format(m.price || 0)}
                                </span>
                                <span className="flex items-center flex-wrap gap-2">
                                  <span className="font-bold text-lg sm:text-xl text-[#173F33]">
                                    {formatBRL(mentorshipDiscountedPrice(m.price || 0))}
                                  </span>
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#173F33] bg-[#FDBE2D]/20 px-2 py-0.5 rounded-full">
                                    30% OFF para assinantes
                                  </span>
                                </span>
                              </div>
                            ) : m.price === 0 ? (
                              <span className="font-bold text-lg sm:text-xl text-[#1C1B18]">
                                Gratuito
                              </span>
                            ) : (
                              <div className="flex flex-col">
                                <span className="font-bold text-lg sm:text-xl text-[#1C1B18]">
                                  {new Intl.NumberFormat('pt-BR', {
                                    style: 'currency',
                                    currency: 'BRL',
                                  }).format(m.price || 0)}
                                </span>
                                <span className="text-[11px] font-semibold text-[#7F7869]">
                                  30% off para assinantes Prata
                                </span>
                              </div>
                            )}
                          </div>

                          <Button
                            size="default"
                            className="rounded-full font-bold bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none h-11 px-5"
                            onClick={() => abrirDetalhe(m.id)}
                            aria-label={`Ver horários de ${m.title}`}
                          >
                            <span>Ver horários</span>
                            <ArrowRight className="w-4 h-4 ml-1.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Mentores listados */}
              {mentors.length > 0 && (
                <div>
                  <h3 className="text-xl sm:text-2xl font-serif font-semibold text-[#1C1B18] mb-6">
                    Mentores Cadastrados
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {mentors.map((m) => (
                      <div
                        key={m.id}
                        className="bg-white rounded-[28px] overflow-hidden border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] hover:shadow-lg transition-all"
                      >
                        {m.photo ? (
                          <div className="aspect-[4/3] overflow-hidden bg-[#FAF8F3]">
                            <img
                              src={safeFileUrl(m, m.photo)}
                              alt={m.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="aspect-[4/3] bg-[#FAF8F3] flex items-center justify-center text-[#7F7869]">
                            <Users className="w-12 h-12" />
                          </div>
                        )}
                        <div className="p-6 sm:p-7">
                          <div className="flex items-center gap-2 mb-2">
                            <Star className="w-4 h-4 text-[#FDBE2D] fill-[#FDBE2D]" />
                            <h4 className="text-xl font-serif font-semibold text-[#1C1B18]">
                              {m.name}
                            </h4>
                          </div>
                          {m.topics && (
                            <p className="text-xs uppercase tracking-wider text-[#173F33] font-bold mb-3">
                              {m.topics}
                            </p>
                          )}
                          <div
                            className="text-sm text-[#5F5A4F] leading-relaxed line-clamp-4"
                            dangerouslySetInnerHTML={{ __html: m.mini_cv }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <WaitlistModal
        isOpen={waitlistOpen}
        onClose={() => setWaitlistOpen(false)}
        plano="mentorias"
        title="Mentorias Educação SST"
        description="Cadastre-se para receber o comunicado exclusivo com os mentores selecionados, datas de abertura e vagas limitadas."
        successMessage="Interesse em mentorias registrado! Você receberá o convite com prioridade assim que a banca de mentores for liberada."
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        setIsOpen={setIsCheckoutOpen}
        itemTitle={selectedMentorship?.title || 'Mentoria'}
        price={selectedMentorship?.price || 0}
        mentorshipId={selectedMentorship?.id}
      />

      {/* Checkout de RESERVA de slot (Parte 2B): price/price_subscriber vêm da
          rota pública de horários — calculados no servidor, nunca no cliente. */}
      {reservaCheckout && (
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
        />
      )}
    </div>
  )
}
