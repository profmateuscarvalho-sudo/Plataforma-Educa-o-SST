import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useIsMentorOrAdmin } from '@/hooks/use-is-mentor-or-admin'
import { useAuth } from '@/hooks/use-auth'
import { useHubData } from '@/components/hub/useHubData'
import { HubHeader } from '@/components/hub/HubHeader'
import { HubGreeting } from '@/components/hub/HubGreeting'
import { HubHighlights } from '@/components/hub/HubHighlights'
import { CategoryCard } from '@/components/student/CategoryCard'
import { MentorshipList } from '@/components/student/MentorshipList'
import { ProductCard } from '@/components/student/ProductCard'
import { MyMagazinesSection } from '@/components/student/MyMagazinesSection'
import { Button } from '@/components/ui/button'
import { ArrowLeft, BookOpen, BookX, Film, Newspaper, Radio, User, Users } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { getLiveSessions } from '@/services/live'
import { getDocProjects } from '@/services/doc_projects'
import { getAnnouncements } from '@/services/announcements'
import type { LiveSession, DocProject, PlatformAnnouncement } from '@/types'
import { useTrackAccess } from '@/hooks/use-track-access'
import { BellRing, Calendar, CalendarDays, ClipboardList, BookMarked } from 'lucide-react'

const PLANO_LABEL: Record<string, string> = {
  free: 'Free',
  prata: 'Prata',
  ouro: 'Ouro',
}

export default function StudentDashboard() {
  const { user, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const hub = useHubData()
  const guardMentor = useIsMentorOrAdmin()

  const [view, setView] = useState<'hub' | 'cursos' | 'revistas' | 'mentorias'>('hub')
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([])
  const [docProjects, setDocProjects] = useState<DocProject[]>([])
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
    getDocProjects()
      .then(setDocProjects)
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

  const cards = useMemo(
    () => [
      {
        title: 'Cursos',
        desc: 'Formação completa em SST',
        icon: BookOpen,
        count: hub.cat.courses.length,
        action: () => setView('cursos'),
      },
      {
        title: 'Revistas',
        desc: 'Acervo científico digital',
        icon: Newspaper,
        count: hub.cat.magazines.length,
        action: () => setView('revistas'),
      },
      {
        title: 'Mentorias',
        desc: 'Sessões com especialistas',
        icon: Users,
        count: mentorships.length,
        action: () => setView('mentorias'),
      },
      {
        title: 'Minhas mentorias',
        desc: 'Suas sessões reservadas',
        icon: CalendarDays,
        count: 0,
        action: () => navigate('/plataforma/minhas-mentorias'),
      },
      ...(!(
        guardMentor.loading === false &&
        guardMentor.user &&
        (guardMentor.user.isAdmin || guardMentor.user.isMentor)
      )
        ? []
        : [
            {
              title: 'Agenda do mentor',
              desc: 'Painel de sessões do mentor',
              icon: Calendar,
              count: 0,
              action: () => navigate('/plataforma/agenda-mentor'),
            },
          ]),
      {
        title: 'Documentários',
        desc: 'Produções audiovisuais',
        icon: Film,
        count: hub.cat.documentaries.length,
        action: () => navigate('/plataforma/documentarios'),
      },
      {
        title: 'Aulas ao Vivo',
        desc: 'Transmissões e gravações',
        icon: Radio,
        count: liveSessions.length,
        action: () => navigate('/plataforma/live-sessions'),
      },
      {
        title: 'Simulados',
        desc: 'Teste seus conhecimentos',
        icon: ClipboardList,
        count: hub.cat.simulados.length,
        action: () => navigate('/plataforma/simulados'),
      },
      {
        title: 'Caderno Virtual',
        desc: 'Mapas e Notas',
        icon: BookMarked,
        count: 0,
        action: () => navigate('/plataforma/caderno'),
      },
      {
        title: 'Meu Perfil',
        desc: 'Gerenciar conta',
        icon: User,
        count: 0,
        action: () => navigate('/plataforma/perfil'),
      },
    ],
    [hub.cat, mentorships, liveSessions, guardMentor, navigate],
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
      <HubHeader
        nome={user.name || 'Aluno'}
        avatarUrl={avatarUrl}
        tierLabel={`Plano ${tierLabel}${!acessoAtivo ? ' (Expirado)' : ''}`}
        onSignOut={() => {
          signOut()
          navigate('/login')
        }}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 md:py-10">
        {view === 'hub' ? (
          <div className="space-y-8">
            <HubGreeting
              nome={user.name || 'Aluno'}
              plano={tierLabel}
              validade={user.contract_end_date || null}
              numeros={hub.numeros}
            />

            <HubHighlights
              emAndamento={hub.emAndamento}
              carregandoAula={hub.carregando}
              revista={hub.revista}
            />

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

                <div>
                  <div className="mb-6">
                    <span className="label-overline mb-1 block">Módulos</span>
                    <h2 className="font-serif text-2xl font-bold">Sua plataforma</h2>
                  </div>
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {cards.map((c) => (
                      <CategoryCard
                        key={c.title}
                        title={c.title}
                        description={c.desc}
                        icon={c.icon}
                        count={c.count}
                        onClick={c.action}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <aside className="space-y-6">
                <div className="sticky top-24 rounded-[28px] border border-[#E6E0D2] bg-white p-6 shadow-sm">
                  <div className="mb-5 flex items-center justify-between border-b border-[#E6E0D2] pb-3">
                    <div className="flex items-center gap-2">
                      <BellRing className="h-4 w-4 text-[#FDBE2D]" />
                      <h2 className="font-serif text-lg font-bold">Quadro de Avisos</h2>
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
                        {a.type === 'Texto Customizado' && a.content && (
                          <div
                            className="prose prose-sm max-w-none pl-4 text-xs text-[#5F5A4F] line-clamp-2"
                            dangerouslySetInnerHTML={{ __html: a.content }}
                          />
                        )}
                      </div>
                    ))}

                    {visibleLives.length > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate(`/plataforma/live/${visibleLives[0].id}`)}
                        className="group block w-full space-y-1 py-4 text-left first:pt-0 last:pb-0"
                      >
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-danger">
                          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-danger" />
                          Ao vivo agora
                        </span>
                        <p className="line-clamp-2 pl-4 text-xs font-medium group-hover:text-danger">
                          {visibleLives[0].title}
                        </p>
                      </button>
                    )}

                    {hub.cat.courses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setView('cursos')}
                        className="group block w-full space-y-1 py-4 text-left first:pt-0 last:pb-0"
                      >
                        <span className="inline-flex items-center gap-2 text-xs font-semibold">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#FDBE2D]" />
                          Novo Curso
                        </span>
                        <p className="line-clamp-2 pl-4 text-xs font-medium text-[#5F5A4F] group-hover:text-[#1C1B18]">
                          {hub.cat.courses[0].title}
                        </p>
                      </button>
                    )}

                    {docProjects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => navigate('/plataforma/documentarios')}
                        className="group block w-full space-y-1 py-4 text-left first:pt-0 last:pb-0"
                      >
                        <span className="inline-flex items-center gap-2 text-xs font-semibold">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-[#FDBE2D]" />
                          Documentário
                        </span>
                        <p className="line-clamp-2 pl-4 text-xs font-medium text-[#5F5A4F] group-hover:text-[#1C1B18]">
                          {docProjects[0].title}
                        </p>
                      </button>
                    )}

                    {mentorships.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setView('mentorias')}
                        className="group block w-full space-y-1 py-4 text-left first:pt-0 last:pb-0"
                      >
                        <span className="inline-flex items-center gap-2 text-xs font-semibold">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-success" />
                          Mentoria Confirmada
                        </span>
                        <p className="line-clamp-2 pl-4 text-xs font-medium text-[#5F5A4F] group-hover:text-[#1C1B18]">
                          {mentorships[0].title}
                        </p>
                      </button>
                    )}

                    {visibleLives.length === 0 &&
                      hub.cat.courses.length === 0 &&
                      docProjects.length === 0 &&
                      mentorships.length === 0 &&
                      announcements.length === 0 && (
                        <p className="py-6 text-center text-xs text-[#5F5A4F]">
                          Nenhum aviso no momento.
                        </p>
                      )}
                  </div>
                </div>
              </aside>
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
