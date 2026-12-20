import { Sparkles, UserRound } from 'lucide-react'
import { Course, Instructor } from '@/types'
import pb from '@/lib/pocketbase/client'

/**
 * PASSO 1C — apresentação de professores e cursos "Em breve" nas telas do
 * aluno (lista do Hub, catálogo público /cursos e páginas do curso).
 * Só apresentação: o bloqueio de acesso de coming_soon já é duplo
 * (access_guard.js no servidor + canAccessCourse em plan-access.ts).
 */

/** Instrutores expandidos do curso (getCourses/getCourse expandem 'instructors'). */
export function getInstructors(course: Course | null | undefined): Instructor[] {
  const lista = (course?.expand?.instructors as Instructor[] | undefined) || []
  return lista.filter((i) => i && i.id)
}

export function instructorPhotoUrl(inst: Instructor, thumb = '200x200'): string | undefined {
  if (!inst.photo) return undefined
  try {
    return pb.files.getUrl(inst, inst.photo, { thumb })
  } catch {
    return undefined
  }
}

/** Iniciais para o fallback sem foto (1ª + última palavra do nome). */
export function iniciais(nome: string): string {
  const partes = (nome || '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primeira = partes[0][0] || ''
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] || '' : ''
  return (primeira + ultima).toUpperCase()
}

/** topics é um texto livre ("NR-10, Medicina do Trabalho") → chips por vírgula. */
export function topicsChips(topics?: string): string[] {
  return (topics || '')
    .split(/[,;]/)
    .map((t) => t.trim())
    .filter(Boolean)
}

/** Em breve vai para o FIM da lista, mantendo a ordem original dentro de cada grupo. */
export function ordenaComingSoonNoFim(courses: Course[]): Course[] {
  return [...courses].sort((a, b) => (a.coming_soon ? 1 : 0) - (b.coming_soon ? 1 : 0))
}

/** Rolagem suave até o primeiro card "Em breve" (âncora 'proximos-lancamentos'). */
export function rolarAteLancamentos() {
  const alvo = document.getElementById('proximos-lancamentos')
  if (!alvo) return
  const reduz =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  alvo.scrollIntoView({ behavior: reduz ? 'auto' : 'smooth', block: 'start' })
}

/** Selo amarelo "Em breve" (usado no card e na página do curso). */
export function EmBreveBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-[#FDBE2D] px-3 py-1 text-xs font-bold text-[#1C1B18] shadow-sm ${className}`}
    >
      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
      Em breve
    </span>
  )
}

/** Foto redonda com fallback de iniciais/ícone. */
export function InstructorAvatar({
  instructor,
  size = 28,
}: {
  instructor: Instructor
  size?: 28 | 72
}) {
  const url = instructorPhotoUrl(instructor)
  const px = `${size}px`
  if (url) {
    return (
      <img
        src={url}
        alt={`Foto de ${instructor.name}`}
        width={size}
        height={size}
        loading="lazy"
        className="shrink-0 rounded-full border border-[#E4DED1] object-cover"
        style={{ width: px, height: px }}
      />
    )
  }
  if (size >= 72) {
    return (
      <span
        aria-hidden="true"
        className="flex shrink-0 items-center justify-center rounded-full bg-[#FAF8F3] text-[#173F33]"
        style={{ width: px, height: px }}
      >
        <UserRound className="h-8 w-8" />
      </span>
    )
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-[#FAF8F3] text-[10px] font-bold text-[#173F33]"
      style={{ width: px, height: px }}
    >
      {iniciais(instructor.name)}
    </span>
  )
}

/** Linha de professores nos cards de lista: foto 28px + nomes abaixo do título. */
export function CourseInstructorsLine({
  course,
  instructorsOverride,
}: {
  course?: Course
  /** Lista já resolvida (quando o pai tem expand?.instructors em mãos). */
  instructorsOverride?: Instructor[]
}) {
  const instrutores = instructorsOverride ?? (course ? getInstructors(course) : [])
  if (instrutores.length === 0) return null
  return (
    <div className="mt-2 flex items-center gap-2">
      <div className="flex -space-x-1.5">
        {instrutores.slice(0, 4).map((i) => (
          <InstructorAvatar key={i.id} instructor={i} size={28} />
        ))}
      </div>
      <p className="text-xs font-medium leading-snug text-[#5F5A4F]">
        {instrutores.length === 1 ? 'Professor: ' : 'Professores: '}
        {instrutores.map((i) => i.name).join(', ')}
      </p>
    </div>
  )
}

/** Faixa amarela discreta no topo das listas de cursos. */
export function LancamentosBanner({ temEmBreve }: { temEmBreve: boolean }) {
  return (
    <div className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-[#F1DDA6] bg-[#FFF6DC] px-4 py-3">
      <Sparkles className="h-4 w-4 shrink-0 text-[#B8912F]" aria-hidden="true" />
      <p className="min-w-[200px] flex-1 text-sm text-[#6B5A23]">
        Novos cursos chegam à plataforma periodicamente. Assinantes Prata e Ouro têm acesso a todos
        os lançamentos.
      </p>
      {temEmBreve && (
        <button
          type="button"
          onClick={rolarAteLancamentos}
          className="rounded text-sm font-semibold text-[#8A6D1F] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#B8912F]"
        >
          Ver próximos lançamentos ↓
        </button>
      )}
    </div>
  )
}

/**
 * Bloco "Sobre o professor" das páginas do curso: foto 72px, nome, temas em
 * chips e bio (HTML rico gravado pelo RichTextEditor no admin).
 * Um bloco por professor; sem professores, não renderiza nada.
 */
export function InstructorAboutBlocks({ course }: { course: Course | null | undefined }) {
  const instrutores = getInstructors(course)
  if (instrutores.length === 0) return null
  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-8 shadow-sm">
      <h2 className="mb-6 font-serif text-2xl font-bold text-secondary">
        {instrutores.length === 1 ? 'Sobre o professor' : 'Sobre os professores'}
      </h2>
      <div className="space-y-8">
        {instrutores.map((i) => (
          <article key={i.id} className="flex flex-col gap-4 sm:flex-row sm:gap-6">
            <InstructorAvatar instructor={i} size={72} />
            <div className="min-w-0 flex-1">
              <h3 className="font-serif text-lg font-semibold text-[#1C1B18]">{i.name}</h3>
              {topicsChips(i.topics).length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Temas de atuação">
                  {topicsChips(i.topics).map((tema) => (
                    <li
                      key={tema}
                      className="rounded-full border border-[#E4DED1] bg-[#FAF8F3] px-2.5 py-0.5 text-xs font-medium text-[#5F5A4F]"
                    >
                      {tema}
                    </li>
                  ))}
                </ul>
              )}
              {i.bio && (
                <div
                  className="mt-3 max-w-none text-sm leading-relaxed text-[#5F5A4F] [&_a]:underline [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_strong]:font-semibold [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
                  dangerouslySetInnerHTML={{ __html: i.bio }}
                />
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
