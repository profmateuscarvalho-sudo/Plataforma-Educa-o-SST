import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { useHubData, urlArquivo } from '@/components/hub/useHubData'
import { useHubTheme } from '@/components/hub/useHubTheme'
import { HubHeader } from '@/components/hub/HubHeader'
import { HubThemePicker } from '@/components/hub/HubThemePicker'
import { HubGreeting } from '@/components/hub/HubGreeting'
import { HubEditionOfMonth } from '@/components/hub/HubEditionOfMonth'
import { HubContinueBanner } from '@/components/hub/HubContinueBanner'
import { HubStudyGrid, type HubStudyItem } from '@/components/hub/HubStudyGrid'

import {
  HubDevLinha,
  HubMural,
  type HubDevItem,
  type HubMuralItem,
  type HubMuralTipo,
} from '@/components/hub/HubDevelopMural'
import { MentoriasListagem } from '@/components/mentorias/MentoriasListagem'
import { CalendarioMentoria } from '@/components/mentorias/CalendarioMentoria'
import { HubAgendaCard } from '@/components/hub/HubAgendaCard'
import { ProductCard } from '@/components/student/ProductCard'
import { MyMagazinesSection } from '@/components/student/MyMagazinesSection'
import { MeusCertificadosSection } from '@/components/student/MeusCertificadosSection'
import { Button } from '@/components/ui/button'
import { ArrowLeft, BookX, Calendar, Newspaper } from 'lucide-react'
import {
  BookOpen,
  BookMarked,
  CalendarDays,
  ClipboardList,
  Film,
  PenLine,
  Radio,
  Users,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { getLiveSessions } from '@/services/live'
import { getAnnouncements } from '@/services/announcements'
import type { LiveSession, PlatformAnnouncement } from '@/types'
import { useTrackAccess } from '@/hooks/use-track-access'
import { useEmpresaVinculo } from '@/hooks/use-empresa-vinculo'
import { LancamentosBanner, ordenaComingSoonNoFim } from '@/components/course/CourseInstructors'
import { listarMinhasColunas, type MinhaColunaVinculo } from '@/services/colunista-colunas'

const PLANO_LABEL: Record<string, string> = {
  free: 'Free',
  prata: 'Prata',
  ouro: 'Ouro',
}

export default function StudentDashboard() {
  const { user, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const hub = useHubData()
  const { tema, temaId, setTema } = useHubTheme()
  const empresaVinculo = useEmpresaVinculo(user?.id)

  const [view, setView] = useState<'hub' | 'cursos' | 'revistas' | 'mentorias'>('hub')
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([])
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([])
  const location = useLocation()

  useTrackAccess('Hub', [view])

  // "Ver cursos" chega como /plataforma?view=cursos (ou /plataforma/cursos no
  // formato antigo) — abre já na lista de cursos do Hub.
  const search = new URLSearchParams(location.search)
  const viewParam = search.get('view')
  useEffect(() => {
    if (location.pathname === '/plataforma/cursos' || viewParam === 'cursos') {
      setView('cursos')
      navigate('/plataforma', { replace: true })
    }
  }, [location.pathname, viewParam, navigate])

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login?redirect=/plataforma')
    }
  }, [loading, user, navigate])

  // Depende de user?.id (não do objeto user): o objeto muda de referência a
  // cada refresh do SDK e isso re-disparava a busca — fonte das piscadas.
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    getLiveSessions()
      .then(setLiveSessions)
      .catch(() => {})
    getAnnouncements()
      .then(setAnnouncements)
      .catch(() => {})
  }, [userId])

  // Passo 2B — visão do assistente: colunas em que o logado assessora alguém.
  // Um card "Coluna de {nome}" por colunista na seção Estudar, sem exigir a
  // flag users.columnist.
  const [colunasAssistidas, setColunasAssistidas] = useState<MinhaColunaVinculo[]>([])
  useEffect(() => {
    if (!userId) return
    listarMinhasColunas().then(setColunasAssistidas)
  }, [userId])

  // Área de mentorias do Hub (view=mentorias): MESMOS cards da página pública
  // /mentorias (MentoriaComInteresse) — sem vaga, selo "Novas datas em breve"
  // + botão "Tenho interesse nesta mentoria"; com vaga, "Ver horários" abre o
  // calendário de reserva na página pública /mentorias?mentoria={id}.
  const abrirMentoriaDetalhe = useCallback(
    (id: string) => {
      navigate(`/mentorias?mentoria=${encodeURIComponent(id)}`)
    },
    [navigate],
  )

  const isLiveVisible = (l: LiveSession) => {
    if (l.status === 'live') return true
    if (l.status !== 'scheduled') return false
    const diff = new Date(l.scheduled_at).getTime() - Date.now()
    return diff <= 30 * 60 * 1000 && diff >= -60 * 60 * 1000
  }
  const visibleLives = liveSessions.filter(isLiveVisible)

  const mentorships = hub.mentorships

  // Simulado do mês: a label vem do dado real (mais recente ativo). Sem
  // simulado ativo, a linha de status cai para o texto genérico.
  const statusSimulados = useMemo(() => {
    const s = hub.cat.simulados[0]
    return s && s.title ? `Simulado do mês: ${s.title}` : 'Teste seus conhecimentos'
  }, [hub.cat.simulados])

  const statusRevistas = useMemo(
    () =>
      hub.cat.magazines.length > 0
        ? `${hub.cat.magazines.length} edições`
        : 'Acervo científico digital',
    [hub.cat.magazines],
  )

  // Atalhos "Estudar": MESMOS destinos e bloqueios de plano da grade anterior
  // (Cursos/Revistas continuam views locais; o restante navega para as
  // páginas que já aplicam o bloqueio por plano).
  const estudar = useMemo<HubStudyItem[]>(
    () => [
      {
        title: 'Cursos',
        status: 'Formação completa em SST',
        icon: BookOpen,
        onOpen: () => setView('cursos'),
      },
      {
        title: 'Simulados',
        status: statusSimulados,
        icon: ClipboardList,
        href: '/plataforma/simulados',
      },
      {
        title: 'Caderno Virtual',
        status: 'Mapas e notas',
        icon: BookMarked,
        href: '/plataforma/caderno',
      },
      {
        title: 'Revistas',
        status: statusRevistas,
        icon: Newspaper,
        onOpen: () => setView('revistas'),
      },
      {
        title: 'Documentários',
        status: 'Produções audiovisuais',
        icon: Film,
        href: '/plataforma/documentarios',
      },
      {
        title: 'Aulas ao Vivo',
        status: 'Transmissões e gravações',
        icon: Radio,
        href: '/plataforma/live-sessions',
      },
      // Atalho do Colunista: só aparece com users.columnist = true.
      ...(user?.columnist
        ? [
            {
              title: 'Minha coluna',
              status: 'Escreva seus artigos',
              icon: PenLine,
              href: '/plataforma/minha-coluna',
            } as HubStudyItem,
          ]
        : []),
      // Passo 2B — assistente do colunista: um card por coluna assistida,
      // levando à visão de assistente (sem exigir users.columnist).
      ...colunasAssistidas.map(
        (c): HubStudyItem => ({
          title: `Coluna de ${c.columnist_name || 'colunista'}`,
          status: c.column_name || 'Assistindo o colunista',
          icon: PenLine,
          href: `/plataforma/minha-coluna?colunista=${encodeURIComponent(c.columnist_id)}`,
        }),
      ),
    ],
    [statusSimulados, statusRevistas, user?.columnist, colunasAssistidas],
  )

  // "Desenvolver": Mentorias (com selo quando Prata/Ouro têm 30% OFF), Minhas
  // mentorias e, para mentor/admin, "Agenda do mentor" (tracejado). A antiga
  // caixa "Suas áreas" foi removida — o atalho vive aqui.
  const desenvolver = useMemo<HubDevItem[]>(
    () => [
      {
        title: 'Mentorias',
        status: 'Sessões com especialistas',
        icon: Users,
        onOpen: () => setView('mentorias'),
        badge: hub.temDescontoMentoria ? '30% OFF para você' : undefined,
      },
      {
        title: 'Minhas mentorias',
        status: 'Suas sessões reservadas',
        icon: CalendarDays,
        href: '/plataforma/minhas-mentorias',
      },
      ...(hub.ehMentorOuAdmin
        ? [
            {
              title: 'Agenda do mentor',
              status: 'Painel de sessões do mentor',
              icon: Calendar,
              href: '/plataforma/agenda-mentor',
              tracejado: true,
            } as HubDevItem,
          ]
        : []),
      // "Submeter artigo": atalho para todos os planos (inclusive Free) —
      // abre /plataforma/submeter-artigo.
      {
        title: 'Submeter artigo',
        status: 'Escreva na Revista Educação SST',
        icon: PenLine,
        href: '/plataforma/submeter-artigo',
      },
    ],
    [hub.temDescontoMentoria, hub.ehMentorOuAdmin],
  )

  // Só a PRIMEIRA carga mostra a tela cheia de "Carregando..." — nas vindas de
  // volta ao Hub o conteúdo vem do cache e o que falta atualiza por baixo.
  const primeiraCarga = loading || !user || (hub.carregando && !hub.jaCarregou)
  if (primeiraCarga) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#FAF8F3] text-sm font-medium text-[#5F5A4F]">
        Carregando...
      </div>
    )
  }

  const tierLabel = PLANO_LABEL[hub.tier] || 'Free'
  const avatarUrl = user.avatar ? pb.files.getUrl(user, user.avatar) : undefined

  const imgThumb = (item: any) =>
    item.thumbnail ? pb.files.getUrl(item, item.thumbnail) : undefined

  const contratoExpirado = !!user.contract_end_date && new Date(user.contract_end_date) < new Date()
  const acessoAtivo = user.role === 'admin' || !contratoExpirado

  // Mural v2 = novidades reais com data e tipo. Avisos do admin SEM tipo
  // (Texto Customizado) não aparecem no Mural. "Aulas ao vivo" entra como
  // tipo próprio quando há transmissão agendada. Sem nada, o bloco some.
  const muralItens: HubMuralItem[] = [
    ...hub.mural,
    ...announcements
      .filter((a) => a.type !== 'Texto Customizado' && a.reference_id)
      .map((a): HubMuralItem => {
        const tipo: HubMuralTipo =
          a.type === 'Novo Curso'
            ? 'curso'
            : a.type === 'Documentário'
              ? 'documentario'
              : a.type === 'Mentoria'
                ? 'mentoria'
                : 'aula-ao-vivo'
        return {
          key: `aviso-${a.id}`,
          tipo,
          titulo: a.title,
          data: a.created || a.updated || new Date().toISOString(),
          href: '/plataforma',
        }
      }),
  ]
  if (visibleLives.length > 0) {
    muralItens.push({
      key: 'live-destaque',
      tipo: 'aula-ao-vivo',
      titulo: visibleLives[0].title,
      data: visibleLives[0].scheduled_at,
      href: `/plataforma/live/${visibleLives[0].id}`,
    })
  }
  muralItens.sort((a, b) => (b.data || '').localeCompare(a.data || ''))

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-[#F6F3EC] text-[#1C1B18] pb-24 sm:pb-28">
      {/* TOPO do Hub: faixa em degradê por TEMA (verde/aurora/escuro) — no
          desktop é uma faixa arredondada (22px) com margem de 16px nas
          laterais/topo; no celular, full-bleed sem margem. Dentro dela:
          header (com seletor de tema), saudação e card da edição do mês.
          O resto da página fica no fundo claro. */}
      <div className="px-0 pt-0 sm:px-4 sm:pt-4">
        <div
          className="transition-[background] duration-300 ease-in-out"
          style={{ background: tema.background, borderRadius: '22px', color: tema.texto }}
        >
          <div className="mx-auto max-w-[1240px] px-4 pb-7 pt-7 sm:px-8 sm:pb-12">
            <HubHeader
              nome={user.name || 'Aluno'}
              avatarUrl={avatarUrl}
              tierLabel={`Plano ${tierLabel}${!acessoAtivo ? ' (Expirado)' : ''}`}
              empresaVinculo={empresaVinculo}
              tema={tema}
              temaId={temaId}
              onSelectTema={setTema}
              onSignOut={() => {
                signOut()
                navigate('/login')
              }}
            />

            <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.35fr] lg:gap-12">
              <div className="space-y-5">
                {/* Seletor de tema no celular: abaixo da saudação */}
                <div className="md:hidden">
                  <HubThemePicker temaId={temaId} onSelect={setTema} tema={tema} />
                </div>
                <HubGreeting
                  nome={user.name || 'Aluno'}
                  plano={tierLabel}
                  validade={user.contract_end_date || null}
                  numeros={hub.numeros}
                  tema={tema}
                />
              </div>
              <HubEditionOfMonth revista={hub.revista} tema={tema} />
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-8 sm:py-8 sm:pb-16">
        {view === 'hub' ? (
          <div className="space-y-10">
            <HubContinueBanner emAndamento={hub.emAndamento} carregandoAula={hub.carregando} />

            <HubStudyGrid itens={estudar} />

            <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
              <div>
                <div className="mb-4">
                  <h2 className="font-serif text-[26px] font-bold text-[#1C1B18]">Desenvolver</h2>
                  <div className="mt-1.5 h-px w-full bg-[#E6E0D2]" aria-hidden="true" />
                </div>
                <div className="grid grid-cols-1 gap-[14px] [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
                  {desenvolver.map((item, i) => (
                    <HubDevLinha key={item.title} item={item} indice={i} />
                  ))}
                </div>

                {/* Agenda SST: TODOS os planos (inclusive Free) — os 3 próximos
                    eventos publicados, via listagem pública da sst_agenda. */}
                <HubAgendaCard />

                <MyMagazinesSection
                  userId={user.id}
                  hide={user.role === 'admin' || hub.tier === 'prata' || hub.tier === 'ouro'}
                />

                <MeusCertificadosSection userId={user.id} />
              </div>

              {muralItens.length > 0 && <HubMural itens={muralItens} />}
            </div>

            {visibleLives.length > 0 && (
              <div>
                <div className="mb-5 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />
                  <h2 className="font-serif text-2xl font-bold">Aulas Ao Vivo</h2>
                </div>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {visibleLives.map((live) => {
                    const d = new Date(live.scheduled_at)
                    const dateStr = d.toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    })
                    const timeStr = d.toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                    const liveThumb = live.thumbnail
                      ? pb.files.getUrl(live, live.thumbnail)
                      : undefined
                    return (
                      <div
                        key={live.id}
                        className="group flex h-full flex-col overflow-hidden rounded-[14px] border border-[#E6E0D2] bg-white transition-all hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(28,27,24,0.08)]"
                      >
                        {liveThumb ? (
                          <div className="relative aspect-[3/2] overflow-hidden bg-[#F4F1E8]">
                            <img
                              src={liveThumb}
                              alt={live.title}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="absolute left-3 top-3">
                              <div className="flex items-center rounded-full bg-danger px-3 py-1 text-xs font-bold text-white shadow-sm">
                                <Radio className="mr-1.5 h-3.5 w-3.5 animate-pulse" />
                                Ao Vivo
                              </div>
                            </div>
                          </div>
                        ) : null}
                        <div className="flex flex-grow flex-col p-6">
                          <span className="label-overline mb-2">Transmissão</span>
                          <h3 className="mb-3 line-clamp-2 font-serif text-lg font-bold leading-tight">
                            {live.title}
                          </h3>
                          <div className="mt-auto space-y-1.5 border-t border-[#E6E0D2] pt-3">
                            <p className="flex items-center gap-1.5 text-xs text-[#5F5A4F]">
                              <Calendar className="h-3.5 w-3.5" /> {dateStr} às {timeStr}
                            </p>
                            {live.instructor_name && (
                              <p className="flex items-center gap-1.5 text-xs text-[#5F5A4F]">
                                Instrutor: {live.instructor_name}
                              </p>
                            )}
                          </div>
                          <Button
                            onClick={() => navigate(`/plataforma/live/${live.id}`)}
                            className="mt-4 h-11 w-full rounded-[12px] bg-[#1F3A2E] font-bold text-[#F4F1E8] hover:bg-[#2A4D3D]"
                          >
                            Acessar Transmissão
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="animate-fade-in">
            <Button
              variant="outline"
              onClick={() => setView('hub')}
              className="mb-8 h-11 rounded-full border-[#E6E0D2] bg-white px-5 font-semibold hover:bg-[#F4F1E8]"
            >
              <ArrowLeft className="mr-2 h-4 w-4" /> Voltar ao Hub
            </Button>
            {view === 'cursos' && (
              <div>
                <LancamentosBanner
                  temEmBreve={hub.cat.courses.some((c) => c.coming_soon === true)}
                />
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {ordenaComingSoonNoFim(hub.cat.courses).length === 0 ? (
                    <p className="col-span-full py-12 text-center text-[#5F5A4F]">
                      Nenhum curso disponível.
                    </p>
                  ) : (
                    ordenaComingSoonNoFim(hub.cat.courses).map((course, idx) => {
                      const emBreve = course.coming_soon === true
                      const status = emBreve
                        ? 'free'
                        : hub.access.getAccessStatus({ ...course, courseId: course.id })
                      return (
                        <div
                          key={course.id}
                          id={
                            emBreve &&
                            !hub.cat.courses.slice(0, idx).some((c) => c.coming_soon === true)
                              ? 'proximos-lancamentos'
                              : undefined
                          }
                          className="min-w-0"
                        >
                          <ProductCard
                            title={course.title}
                            description={course.description || ''}
                            imageUrl={imgThumb(course)}
                            status={status}
                            category="Curso"
                            accessUrl={`/plataforma/curso/${course.id}`}
                            price={course.price}
                            emBreve={emBreve}
                            launchLabel={course.launch_label}
                            instructors={course.expand?.instructors}
                          />
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )}
            {view === 'revistas' && (
              <div>
                <div className="mb-6">
                  <span className="label-overline">Acervo de revistas</span>
                </div>
                {hub.cat.magazines.length === 0 ? (
                  <div className="space-y-3 rounded-[14px] border border-[#E6E0D2] bg-white p-12 text-center text-[#5F5A4F]">
                    <BookX className="mx-auto h-12 w-12 text-[#5F5A4F]/50" />
                    <p className="font-serif text-lg font-semibold">Nenhuma revista disponível.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                    {hub.cat.magazines.map((mag) => (
                      <button
                        key={mag.id}
                        type="button"
                        onClick={() => navigate(`/plataforma/revista/${mag.id}`)}
                        className="group text-left"
                      >
                        <div className="aspect-[3/4] overflow-hidden rounded-[14px] border border-[#E6E0D2] bg-white shadow-sm transition-all group-hover:-translate-y-1 group-hover:shadow-[0_18px_40px_rgba(28,27,24,0.12)]">
                          {mag.thumbnail ? (
                            <img
                              src={pb.files.getUrl(mag, mag.thumbnail)}
                              alt={mag.title}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <Newspaper className="h-12 w-12 text-[#5F5A4F]/60" />
                            </div>
                          )}
                        </div>
                        <h3 className="mt-3 line-clamp-2 font-serif text-base font-bold">
                          {mag.title}
                        </h3>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {view === 'mentorias' && (
              <MentoriasListagem
                mentorships={mentorships}
                temDesconto={hub.temDescontoMentoria}
                onAbrir={abrirMentoriaDetalhe}
                ocultarTitulo
              />
            )}
          </div>
        )}
      </main>
    </div>
  )
}
