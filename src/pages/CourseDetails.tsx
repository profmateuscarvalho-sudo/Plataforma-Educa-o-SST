import { Link, useParams } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  CheckCircle2,
  PlayCircle,
  Award,
  Share2,
  Clock,
  BarChart3,
  Layers,
  ChevronDown,
  Sparkles,
} from 'lucide-react'
import { CheckoutModal } from '@/components/CheckoutModal'
import { LeadForm } from '@/components/LeadForm'
import { getCourse } from '@/services/courses'
import { getCourseModules, getCourseLessons } from '@/services/curriculum'
import { Course, Lesson, Module } from '@/types'
import pb from '@/lib/pocketbase/client'
import { setMetaTags } from '@/lib/utils'
import { PUBLIC_URL, getSharePreviewUrl } from '@/lib/constants'
import { useToast } from '@/hooks/use-toast'
import { LockedBadge, LockedCta } from '@/components/LockedBadge'
import { useStudentAccess } from '@/hooks/use-student-access'
import {
  EmBreveBadge,
  InstructorAboutBlocks,
  getInstructors,
  InstructorAvatar,
} from '@/components/course/CourseInstructors'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Parágrafos de um texto livre (intro) — quebras em branco separam parágrafos. */
function paragrafos(texto?: string): string[] {
  return (texto || '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
}

export default function CourseDetails() {
  const { id } = useParams()
  const [course, setCourse] = useState<Course | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
  const { toast } = useToast()
  // Detalhe permanece público; acesso (aulas) depende do plano. Prata/Ouro, compra
  // avulsa ou curso is_free liberam; caso contrário, CTA leva a /planos.
  const { canAccessCourse, loading: accessLoading } = useStudentAccess()
  const emBreve = course?.coming_soon === true
  const courseLocked = !!course && !accessLoading && !canAccessCourse(course)
  // Prata libera TODOS os cursos pagos (plan-access.canAccessCourse → tierAllows(tier,'prata'));
  // caixinha do Prata só para curso pago liberado (is_free e coming_soon ficam de fora).
  const prataInclui = !!course && !emBreve && !course.is_free
  const temAcesso = !!course && !accessLoading && !emBreve && canAccessCourse(course)

  useEffect(() => {
    if (!id) return
    getCourse(id).then(setCourse).catch(console.error)
    // PASSO 3: leitura pública do currículo (migração 0223) — título/descrição/
    // tópicos dos módulos e título das aulas. A página nunca exibe panda_video_id.
    getCourseModules(id)
      .then(setModules)
      .catch(() => setModules([]))
    getCourseLessons(id)
      .then(setLessons)
      .catch(() => setLessons([]))
  }, [id])

  const aulasPorModulo = useMemo(() => {
    const mapa: Record<string, Lesson[]> = {}
    for (const l of lessons) {
      if (!l.module) continue
      ;(mapa[l.module] ||= []).push(l)
    }
    return mapa
  }, [lessons])

  const instrutores = useMemo(() => getInstructors(course), [course])

  const introParagrafos = useMemo(
    () =>
      paragrafos(course?.intro).length > 0
        ? paragrafos(course?.intro)
        : paragrafos(course?.description),
    [course?.intro, course?.description],
  )
  const outcomes = useMemo(() => paragrafos(course?.outcomes), [course?.outcomes])

  const shareUrl = getSharePreviewUrl('cursos', id || '')

  useEffect(() => {
    if (course) {
      const imgUrl = course.thumbnail
        ? `${PUBLIC_URL}/api/files/${course.collectionId}/${course.id}/${course.thumbnail}`
        : 'https://img.usecurling.com/p/1200/630?q=education%20course&color=green'
      setMetaTags({
        title: `${course.title} | Educação SST`,
        description: course.description || 'Curso de Segurança e Saúde no Trabalho.',
        image: imgUrl,
        url: `${PUBLIC_URL}/cursos/${id}`,
      })
    }
  }, [course, id])

  if (!course) return <div className="p-20 text-center text-2xl">Carregando...</div>

  const imgUrl = course.thumbnail
    ? pb.files.getUrl(course, course.thumbnail)
    : 'https://img.usecurling.com/p/800/400?q=education&color=green'

  const chips: { icon: typeof Clock; label: string }[] = []
  if (course.workload) chips.push({ icon: Clock, label: `Carga horária ${course.workload}` })
  if (course.level) chips.push({ icon: BarChart3, label: `Nível ${course.level}` })
  if (modules.length > 0)
    chips.push({
      icon: Layers,
      label: `${modules.length} ${modules.length === 1 ? 'módulo' : 'módulos'}`,
    })
  if (lessons.length > 0)
    chips.push({
      icon: PlayCircle,
      label: `${lessons.length} ${lessons.length === 1 ? 'aula' : 'aulas'}`,
    })

  const comprar = (
    <Button
      size="lg"
      className="w-full h-14 text-lg font-bold shadow-lg shadow-primary/20 rounded-full bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18]"
      onClick={() => setIsCheckoutOpen(true)}
    >
      Comprar Curso
    </Button>
  )

  const acessar = (
    <Button
      asChild
      size="lg"
      className="w-full h-14 text-lg font-bold shadow-lg shadow-primary/20 rounded-full bg-[#173F33] hover:bg-[#173F33]/90 text-[#F4F1E8]"
    >
      <Link to={`/plataforma/curso/${course.id}`}>Acessar curso</Link>
    </Button>
  )

  return (
    <div className="min-h-dvh bg-[#FAF8F3] text-[#1C1B18] pb-32 lg:pb-24">
      {/* 1 · TOPO — 2 colunas no desktop; card de compra vira barra fixa no mobile */}
      <section className="border-b border-[#E4DED1] bg-background">
        <div className="container mx-auto px-4 pt-[72px] pb-10 max-w-6xl">
          <div className="flex flex-col lg:flex-row gap-10 items-start">
            <div className="flex-1 min-w-0 space-y-5">
              {course.category && (
                <span className="label-overline inline-block">{course.category}</span>
              )}
              <h1 className="text-3xl md:text-4xl lg:text-5xl font-serif font-semibold text-[#1C1B18] tracking-tight text-balance">
                {course.title}
              </h1>
              {course.subtitle && (
                <p className="text-base md:text-lg text-[#5F5A4F] leading-relaxed text-balance">
                  {course.subtitle}
                </p>
              )}

              {instrutores.length > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex -space-x-1.5">
                    {instrutores.slice(0, 4).map((i) => (
                      <InstructorAvatar key={i.id} instructor={i} size={28} />
                    ))}
                  </div>
                  <p className="text-sm font-medium text-[#5F5A4F]">
                    {instrutores.length === 1 ? 'Professor: ' : 'Professores: '}
                    {instrutores.map((i) => i.name).join(', ')}
                  </p>
                </div>
              )}

              {chips.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label="Informações do curso">
                  {chips.map(({ icon: Icone, label }) => (
                    <li
                      key={label}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E4DED1] bg-white px-3 py-1.5 text-xs font-semibold text-[#5F5A4F]"
                    >
                      <Icone className="h-3.5 w-3.5 text-[#173F33]" aria-hidden="true" />
                      {label}
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-foreground pt-1">
                {emBreve ? (
                  <EmBreveBadge />
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <Award className="text-primary w-5 h-5" /> Certificado de Conclusão
                  </span>
                )}
                {emBreve && course.launch_label && (
                  <span className="text-[#8A6D1F]">Lançamento: {course.launch_label}</span>
                )}
              </div>
            </div>

            {/* Card de compra (desktop) */}
            <div className="hidden lg:block w-full lg:w-96 shrink-0 lg:sticky lg:top-24">
              <div className="bg-white p-6 rounded-[28px] shadow-sm border border-[#E4DED1]">
                <img
                  src={imgUrl}
                  alt={course.title}
                  width={384}
                  height={216}
                  className="w-full aspect-video object-cover rounded-2xl mb-6"
                />
                <div className="text-center mb-5">
                  <p className="text-xs uppercase tracking-wider text-[#7F7869] font-bold mb-1">
                    {course.is_free ? 'Incluso no plano' : 'Investimento'}
                  </p>
                  <p className="text-4xl font-bold text-[#173F33]">
                    {course.is_free ? 'Gratuito' : brl.format(course.price || 0)}
                  </p>
                  {!course.is_free && (
                    <p className="text-xs text-[#7F7869] mt-2">
                      Acesso pelo Plano Prata — sem custo adicional para assinantes.
                    </p>
                  )}
                </div>
                {emBreve ? (
                  <p className="rounded-xl border border-[#F1DDA6] bg-[#FFF6DC] p-4 text-center text-sm font-semibold text-[#8A6D1F]">
                    Em breve na plataforma — aguarde o lançamento.
                  </p>
                ) : (
                  <>
                    {courseLocked && (
                      <div className="mb-4 space-y-3">
                        <LockedBadge className="w-full justify-center" />
                        <LockedCta className="w-full justify-center h-11 text-sm" />
                        <p className="text-xs text-center text-[#7F7869]">
                          Ou compre o curso avulso abaixo — a compra libera o acesso a todas as
                          aulas.
                        </p>
                      </div>
                    )}
                    {temAcesso ? acessar : comprar}
                    {prataInclui && (
                      <div className="mt-4 rounded-xl border border-[#F1E7D2] bg-[#FDF6E3] p-4 flex items-start gap-3">
                        <Sparkles
                          className="w-5 h-5 shrink-0 mt-0.5 text-[#8A6D1F]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-sm leading-relaxed text-[#3D3A33]">
                            Este curso está incluso no Plano Prata. Assinantes Prata e Ouro assistem
                            sem custo adicional.
                          </p>
                          <Link
                            to="/assinar"
                            className="inline-flex items-center mt-1 text-sm font-bold text-[#173F33] underline underline-offset-4 hover:text-[#0F2C23] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#173F33]"
                          >
                            Conhecer o Plano Prata →
                          </Link>
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-center text-[#7F7869] mt-3">
                      Acesso imediato após confirmação do pagamento. Garantia de 7 dias.
                    </p>
                  </>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full mt-3 rounded-full border-[#E4DED1]"
                  onClick={() => {
                    navigator.clipboard.writeText(shareUrl)
                    toast({
                      title: 'Link copiado!',
                      description: 'Compartilhe o curso com seus colegas.',
                    })
                  }}
                >
                  <Share2 className="w-4 h-4 mr-2" /> Compartilhar
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-6xl">
        <div className="flex flex-col lg:flex-row gap-12 items-start mt-12">
          <div className="flex-1 min-w-0 space-y-14">
            {/* 2 · APRESENTAÇÃO */}
            {introParagrafos.length > 0 && (
              <section aria-labelledby="apresentacao-titulo">
                <h2
                  id="apresentacao-titulo"
                  className="text-2xl md:text-3xl font-serif font-bold text-[#173F33] mb-5"
                >
                  Apresentação
                </h2>
                <div className="max-w-[680px] space-y-4 text-base leading-relaxed text-[#3D3A33]">
                  {introParagrafos.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
              </section>
            )}

            {/* 3 · O QUE VOCÊ VAI VER — módulos numerados em acordeões */}
            {modules.length > 0 && (
              <section aria-labelledby="conteudo-titulo">
                <h2
                  id="conteudo-titulo"
                  className="text-2xl md:text-3xl font-serif font-bold text-[#173F33] mb-6"
                >
                  O que você vai ver
                </h2>
                <div className="space-y-3">
                  {modules.map((m, idx) => (
                    <ModuleAcordeao
                      key={m.id}
                      indice={idx}
                      modulo={m}
                      aulas={(aulasPorModulo[m.id] || []).map((l) => l.title)}
                      abertoPorPadrao={idx === 0}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 4 · OUTCOMES */}
            {outcomes.length > 0 && (
              <section aria-labelledby="outcomes-titulo">
                <h2
                  id="outcomes-titulo"
                  className="text-2xl md:text-3xl font-serif font-bold text-[#173F33] mb-6"
                >
                  Ao final, você terá referências para
                </h2>
                <ul className="space-y-3">
                  {outcomes.map((o, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-3 bg-white rounded-2xl border border-[#E4DED1] p-4 sm:p-5"
                    >
                      <CheckCircle2
                        className="h-5 w-5 shrink-0 mt-0.5 text-[#2E7D32]"
                        aria-hidden="true"
                      />
                      <span className="text-sm sm:text-base leading-relaxed text-[#3D3A33]">
                        {o}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 5 · SOBRE O PROFESSOR (bloco que já existe) */}
            <InstructorAboutBlocks course={course} />
          </div>

          {/* Coluna lateral (desktop): dúvidas — o card de compra ficou no topo */}
          <div className="hidden lg:block w-full lg:w-96 shrink-0 space-y-6">
            <div className="bg-[#173F33] p-6 rounded-[28px] text-white">
              <h3 className="font-serif font-bold text-xl mb-2 text-[#FDBE2D]">Dúvidas?</h3>
              <p className="text-sm text-slate-300 mb-4">
                Fale com um consultor para entender se este curso é o ideal para você.
              </p>
              <LeadForm variant="dark" />
            </div>
          </div>
        </div>
      </div>

      {/* 6 · FAIXA FINAL VERDE */}
      {!emBreve && (
        <section className="container mx-auto px-4 max-w-6xl mt-16" aria-label="Comprar curso">
          <div className="bg-[#173F33] rounded-[28px] px-6 py-10 sm:px-12 sm:py-14 text-center">
            <h2 className="font-serif text-2xl sm:text-3xl md:text-4xl font-bold text-[#F4F1E8] text-balance">
              {course.title}
            </h2>
            {!course.is_free && (
              <p className="text-[#F4F1E8]/80 mt-3 text-sm sm:text-base">
                {brl.format(course.price || 0)} · Acesso pelo Plano Prata
              </p>
            )}
            <div className="mt-7 max-w-xs mx-auto">{temAcesso ? acessar : comprar}</div>
          </div>
        </section>
      )}

      {/* Barra fixa de compra (mobile 390px) */}
      {!emBreve && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#E4DED1] bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div
            className="container mx-auto px-4 max-w-6xl py-3 flex items-center gap-4"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-wider text-[#7F7869] font-bold">
                {course.is_free ? 'Incluso no plano' : 'Investimento'}
              </p>
              <p className="text-xl font-bold text-[#173F33] leading-tight truncate">
                {course.is_free ? 'Gratuito' : brl.format(course.price || 0)}
              </p>
            </div>
            {temAcesso ? (
              <Button
                asChild
                size="lg"
                className="h-12 px-6 font-bold rounded-full bg-[#173F33] hover:bg-[#173F33]/90 text-[#F4F1E8] shadow-none shrink-0"
              >
                <Link to={`/plataforma/curso/${course.id}`}>Acessar curso</Link>
              </Button>
            ) : (
              <Button
                size="lg"
                className="h-12 px-6 font-bold rounded-full bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none shrink-0"
                onClick={() => setIsCheckoutOpen(true)}
              >
                Comprar Curso
              </Button>
            )}
          </div>
        </div>
      )}

      <CheckoutModal
        isOpen={isCheckoutOpen}
        setIsOpen={setIsCheckoutOpen}
        itemTitle={course.title}
        price={course.price}
        courseId={course.id}
      />
    </div>
  )
}

/** Acordeão de um módulo: Módulo N + título, descrição, tópicos e títulos de aula. */
function ModuleAcordeao({
  indice,
  modulo,
  aulas,
  abertoPorPadrao,
}: {
  indice: number
  modulo: Module
  aulas: string[]
  abertoPorPadrao: boolean
}) {
  const [aberto, setAberto] = useState(abertoPorPadrao)
  const topicos = paragrafos(modulo.topics)
  const idBotao = `modulo-botao-${modulo.id}`
  const idPainel = `modulo-painel-${modulo.id}`

  return (
    <div className="bg-white rounded-2xl border border-[#E4DED1] overflow-hidden">
      <button
        type="button"
        id={idBotao}
        aria-expanded={aberto}
        aria-controls={idPainel}
        onClick={() => setAberto((a) => !a)}
        className="w-full flex items-center gap-4 p-4 sm:p-5 text-left hover:bg-[#FAF8F3] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#173F33]"
      >
        <span
          aria-hidden="true"
          className="shrink-0 w-9 h-9 rounded-full bg-[#173F33] text-[#F4F1E8] flex items-center justify-center text-sm font-bold"
        >
          {indice + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] uppercase tracking-wider font-bold text-[#7F7869]">
            Módulo {indice + 1}
          </span>
          <span className="block font-serif text-lg font-semibold text-[#1C1B18] leading-snug">
            {modulo.title}
          </span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-[#7F7869] transition-transform duration-200 motion-reduce:transition-none ${
            aberto ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>
      {aberto && (
        <div id={idPainel} role="region" aria-labelledby={idBotao} className="px-4 sm:px-5 pb-5">
          {modulo.description && (
            <p className="text-sm leading-relaxed text-[#5F5A4F] mb-4">{modulo.description}</p>
          )}
          {topicos.length > 0 && (
            <ul className="space-y-1.5 mb-4">
              {topicos.map((t, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 text-sm leading-relaxed text-[#3D3A33]"
                >
                  <span
                    aria-hidden="true"
                    className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#FDBE2D]"
                  />
                  {t}
                </li>
              ))}
            </ul>
          )}
          {aulas.length > 0 && (
            <div className="rounded-xl bg-[#FAF8F3] border border-[#E4DED1] p-4">
              <p className="text-[11px] uppercase tracking-wider font-bold text-[#7F7869] mb-2">
                Aulas
              </p>
              <ul className="space-y-1.5">
                {aulas.map((titulo, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2 text-sm text-[#3D3A33] leading-snug"
                  >
                    <PlayCircle className="h-4 w-4 shrink-0 text-[#173F33]" aria-hidden="true" />
                    {titulo}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
