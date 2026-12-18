import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { useHubData } from '@/components/hub/useHubData'
import { HubHeader } from '@/components/hub/HubHeader'
import { HubGreeting } from '@/components/hub/HubGreeting'
import { HubHighlights } from '@/components/hub/HubHighlights'
import { HubEditionOfMonth } from '@/components/hub/HubEditionOfMonth'
import { HubSections, type HubSection } from '@/components/hub/HubSections'
import { MentorshipList } from '@/components/student/MentorshipList'
import { ProductCard } from '@/components/student/ProductCard'
import { MyMagazinesSection } from '@/components/student/MyMagazinesSection'
import { Button } from '@/components/ui/button'
import {
  ArrowLeft,
  BookOpen,
  BookX,
  Calendar,
  Film,
  Newspaper,
  Radio,
  User,
  Users,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { getLiveSessions } from '@/services/live'
import { getAnnouncements } from '@/services/announcements'
import type { LiveSession, PlatformAnnouncement } from '@/types'
import { useTrackAccess } from '@/hooks/use-track-access'
import { BellRing, CalendarDays, ClipboardList, BookMarked } from 'lucide-react'

const PLANO_LABEL: Record<string, string> = {
  free: 'Free',
  prata: 'Prata',
  ouro: 'Ouro',
}

export default function StudentDashboard() {
  const { user, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const hub = useHubData()

  const [view, setView] = useState<'hub' | 'cursos' | 'revistas' | 'mentorias'>('hub')
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([])
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>([])

  useTrackAccess('Hub', [view])

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login?redirect=/plataforma')
    }
  }, [loading, user, navigate])

  useEffect(() => {
    if (!user) return
    getLiveSessions()
      .then(setLiveSessions)
      .catch(() => {})
    getAnnouncements()
      .then(setAnnouncements)
      .catch(() => {})
  }, [user])

  const isLiveVisible = (l: LiveSession) => {
    if (l.status === 'live') return true
    if (l.status !== 'scheduled') return false
    const diff = new Date(l.scheduled_at).getTime() - Date.now()
    return diff <= 30 * 60 * 1000 && diff >= -60 * 60 * 1000
  }
  const visibleLives = liveSessions.filter(isLiveVisible)

  const mentorships = hub.mentorships

  // Seções "Estudar" e "Desenvolver": MESMOS destinos e bloqueio da grade
  // anterior (Cursos/Revistas/Mentorias continuam views locais; o restante
  // navega para as páginas que já aplicam o bloqueio por plano). "Meu Perfil"
  // saiu daqui — vive no menu do avatar do HubHeader; "Agenda do mentor"
  // (mentor/admin) vive na caixa "Suas áreas" abaixo.
  const secoes = useMemo<HubSection[]>(
    () => [
      {
        titulo: 'Estudar',
        overline: 'Conteúdo',
        cards: [
          {
            title: 'Cursos',
            status: 'Formação completa em SST',
            icon: BookOpen,
            onOpen: () => setView('cursos'),
          },
          {
            title: 'Simulados',
            status: 'Teste seus conhecimentos',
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
            status: 'Acervo científico digital',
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
        ],
      },
      {
        titulo: 'Desenvolver',
        overline: 'Crescimento',
        cards: [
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
        ],
      },
    ],
    [hub.temDescontoMentoria],
  )

  if (loading || !user || hub.carregando) {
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

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-[#FAF8F3] text-[#1C1B18] pb-24 sm:pb-28">
      {/* TOPO ESCURO do Hub: faixa full-width #13201A com header, saudação e
          card da edição do mês. O resto da página fica no fundo claro. */}
      <div className="w-full bg-[#13201A] text-[#F4F1E8]">
        <div className="mx-auto max-w-[1240px] px-4 pb-8 pt-1 sm:px-8 sm:pb-[56px] sm:pt-0">
          <HubHeader
            nome={user.name || 'Aluno'}
            avatarUrl={avatarUrl}
            tierLabel={`Plano ${tierLabel}${!acessoAtivo ? ' (Expirado)' : ''}`}
            onSignOut={() => {
              signOut()
              navigate('/login')
            }}
          />

          <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.35fr] lg:gap-12">
            <HubGreeting
              nome={user.name || 'Aluno'}
              plano={tierLabel}
              validade={user.contract_end_date || null}
              numeros={hub.numeros}
            />
            <HubEditionOfMonth revista={hub.revista} />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8 md:py-10">
        {view === 'hub' ? (
          <div className="space-y-8">
            <HubHighlights emAndamento={hub.emAndamento} carregandoAula={hub.carregando} />

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-10">
                <MyMagazinesSection
                  userId={user.id}
                  hide={user.role === 'admin' || hub.tier === 'prata' || hub.tier === 'ouro'}
                />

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
                            className="group flex h-full flex-col overflow-hidden rounded-[28px] border border-[#E6E0D2] bg-white transition-all hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(28,27,24,0.08)]"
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
                                    <User className="h-3.5 w-3.5" /> Instrutor:{' '}
                                    {live.instructor_name}
                                  </p>
                                )}
                              </div>
                              <Button
                                onClick={() => navigate(`/plataforma/live/${live.id}`)}
                                className="mt-4 h-11 w-full rounded-full bg-[#FDBE2D] font-bold text-[#1C1B18] hover:bg-[#F0AF17]"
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

                <HubSections secoes={secoes} />

                {/* "Suas áreas": só mentor/admin (mesma regra de hoje — registro
                    em mentors pelo e-mail, ou role admin). "Meus artigos" e
                    Eventos vêm em etapas seguintes. */}
                {hub.ehMentorOuAdmin && (
                  <section
                    aria-label="Suas áreas"
                    className="rounded-[24px] border-2 border-dashed border-[#E6E0D2] p-5"
                  >
                    <span className="label-overline mb-3 block">Suas áreas</span>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <Link
                        to="/plataforma/agenda-mentor"
                        aria-label="Agenda do mentor"
                        className="group relative flex h-full flex-col rounded-[20px] border border-[#E6E0D2] bg-white p-5 text-left transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(28,27,24,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
                      >
                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F4F1E8] text-[#1C1B18] transition-colors group-hover:bg-[#FDBE2D]/25">
                          <Calendar className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                        </span>
                        <h3 className="mt-4 font-sans text-base font-semibold tracking-tight text-[#1C1B18]">
                          Agenda do mentor
                        </h3>
                        <p className="mt-0.5 text-sm leading-snug text-[#5F5A4F] line-clamp-1">
                          Painel de sessões do mentor
                        </p>
                      </Link>
                    </div>
                  </section>
                )}
              </div>

              {announcements.length + hub.mural.length > 0 && (
                <aside className="space-y-6">
                  <div className="sticky top-24 rounded-[28px] border border-[#E6E0D2] bg-white p-6 shadow-sm">
                    <div className="mb-5 flex items-center justify-between border-b border-[#E6E0D2] pb-3">
                      <div className="flex items-center gap-2">
                        <BellRing className="h-4 w-4 text-[#FDBE2D]" />
                        <h2 className="font-serif text-lg font-bold">Mural</h2>
                      </div>
                      <span className="label-overline text-[10px]">Atualizações</span>
                    </div>

                    <div className="divide-y divide-[#E6E0D2]">
                      {announcements.map((a) => (
                        <div key={a.id} className="group space-y-1 py-4 first:pt-0 last:pb-0">
                          <div className="flex items-center gap-2">
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#FDBE2D]" />
                            <p className="text-xs font-bold transition-colors group-hover:text-[#8A6A10]">
                              {a.title}
                            </p>
                          </div>
                        </div>
                      ))}

                      {hub.mural.map((item) => (
                        <Link
                          key={item.key}
                          to={item.href}
                          className="group block space-y-1 py-4 text-left first:pt-0 last:pb-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] rounded"
                        >
                          <span className="inline-flex items-center gap-2 text-xs font-semibold">
                            <span className={'h-2 w-2 shrink-0 rounded-full ' + item.cor} />
                            {item.rotulo}
                          </span>
                          <p className="line-clamp-2 pl-4 text-xs font-medium text-[#5F5A4F] group-hover:text-[#1C1B18]">
                            {item.texto}
                          </p>
                        </Link>
                      ))}
                    </div>
                  </div>
                </aside>
              )}
            </div>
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
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {hub.cat.courses.length === 0 ? (
                  <p className="col-span-full py-12 text-center text-[#5F5A4F]">
                    Nenhum curso disponível.
                  </p>
                ) : (
                  hub.cat.courses.map((course) => {
                    const status = hub.access.getAccessStatus({
                      ...course,
                      courseId: course.id,
                    })
                    return (
                      <ProductCard
                        key={course.id}
                        title={course.title}
                        description={course.description || ''}
                        imageUrl={imgThumb(course)}
                        status={status}
                        category="Curso"
                        accessUrl={`/plataforma/curso/${course.id}`}
                        price={course.price}
                      />
                    )
                  })
                )}
              </div>
            )}
            {view === 'revistas' && (
              <div>
                <div className="mb-6">
                  <span className="label-overline">Acervo de revistas</span>
                </div>
                {hub.cat.magazines.length === 0 ? (
                  <div className="space-y-3 rounded-[28px] border border-[#E6E0D2] bg-white p-12 text-center text-[#5F5A4F]">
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
                        <div className="aspect-[3/4] overflow-hidden rounded-2xl border border-[#E6E0D2] bg-white shadow-sm transition-all group-hover:-translate-y-1 group-hover:shadow-[0_18px_40px_rgba(28,27,24,0.12)]">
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
            {view === 'mentorias' && <MentorshipList mentorships={mentorships} />}
          </div>
        )}
      </main>
    </div>
  )
}
