import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useStudentAccess } from '@/hooks/use-student-access'
import { useStudentCatalog } from '@/hooks/use-student-catalog'
import { useIsMentorOrAdmin } from '@/hooks/use-is-mentor-or-admin'
import pb from '@/lib/pocketbase/client'
import { getCourseModules, getCourseLessons } from '@/services/curriculum'
import { getMentorships } from '@/services/mentorships'
import type { Course, Lesson, Magazine, Mentorship, Module } from '@/types'

export interface CursoEmAndamento {
  course: Course
  modulo: Module | null
  aula: Lesson | null
  aulaIndex: number
  totalAulas: number
  pct: number
}

export interface MuralItem {
  key: string
  cor: string // amarelo novidade | verde confirmado | tinta
  rotulo: string
  texto: string
  href: string
}

export function useHubData() {
  const { user } = useAuth()
  const access = useStudentAccess()
  const cat = useStudentCatalog()
  const guardMentor = useIsMentorOrAdmin()
  const [mentorships, setMentorships] = useState<Mentorship[]>([])
  const [emAndamento, setEmAndamento] = useState<CursoEmAndamento | null>(null)
  const [carregandoAula, setCarregandoAula] = useState(true)

  const tier = access.activeTier === 'none' ? 'free' : access.activeTier
  const ehMentorOuAdmin = Boolean(
    !guardMentor.loading &&
    guardMentor.user &&
    (guardMentor.user.isAdmin || guardMentor.user.isMentor),
  )

  // Acesso Prata/Ouro: mesmo bloqueio por contract_end_date já resolvido em access.activeTier.
  const temDescontoMentoria = access.hasMentorshipDiscount()

  useEffect(() => {
    if (!user) return
    getMentorships()
      .then(setMentorships)
      .catch(() => {})
  }, [user])

  // Último curso em andamento: o mais recente que o aluno pode acessar, tem
  // aulas e ainda não foi 100% concluído. Popula "Continue de onde parou".
  useEffect(() => {
    let vivo = true
    setCarregandoAula(true)
    if (!user || cat.loading) return
    const candidatos = cat.courses.filter((c) =>
      access.canAccessCourse({ id: c.id, is_free: c.is_free }),
    )
    if (candidatos.length === 0) {
      setEmAndamento(null)
      setCarregandoAula(false)
      return
    }
    ;(async () => {
      try {
        for (const course of candidatos) {
          const [mods, aulas, comps] = await Promise.all([
            getCourseModules(course.id).catch(() => [] as Module[]),
            getCourseLessons(course.id).catch(() => [] as Lesson[]),
            pb
              .collection('lesson_completions')
              .getFullList({ filter: `user="${user.id}"` })
              .catch(() => []),
          ])
          if (!vivo) return
          if (aulas.length === 0) continue
          const feitas = new Set(comps.map((c: any) => c.lesson))
          const restantes = aulas.filter((a) => !feitas.has(a.id))
          if (restantes.length === 0) continue // 100% concluído: próximo candidato
          const aula = restantes[0]
          const modulo = mods.find((m) => m.id === aula.module) || null
          const pct = Math.round(((aulas.length - restantes.length) / aulas.length) * 100)
          setEmAndamento({
            course,
            modulo,
            aula,
            aulaIndex: aulas.indexOf(aula) + 1,
            totalAulas: aulas.length,
            pct,
          })
          break
        }
      } finally {
        if (vivo) setCarregandoAula(false)
      }
    })()
    return () => {
      vivo = false
    }
  }, [user, cat.loading, cat.courses])

  // Revista do mês: edição mais recente (is_featured primeiro, depois -created).
  const revista: Magazine | null = useMemo(() => {
    const lista = [...cat.magazines]
    lista.sort((a, b) => {
      if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1
      return (b.created || '').localeCompare(a.created || '')
    })
    return lista[0] || null
  }, [cat.magazines])

  // Mini-cards do topo — SÓ números que já existem no sistema. Aula do curso
  // atual = % de conclusão do curso em andamento; edições/simulados = coleções
  // que o aluno já acessa. Sem dado, o mini-card não é renderizado.
  const numeros = useMemo(() => {
    const itens: { valor: string; rotulo: string }[] = []
    if (emAndamento) itens.push({ valor: `${emAndamento.pct}%`, rotulo: 'do curso atual' })
    if (cat.magazines.length > 0)
      itens.push({ valor: String(cat.magazines.length), rotulo: 'edições no acervo' })
    if (cat.simulados.length > 0)
      itens.push({ valor: String(cat.simulados.length), rotulo: 'simulados disponíveis' })
    return itens.slice(0, 3)
  }, [emAndamento, cat.magazines, cat.simulados])

  // Mural: novidades reais do sistema. Sem dados, o bloco é escondido.
  const mural = useMemo<MuralItem[]>(() => {
    const itens: MuralItem[] = []
    if (revista)
      itens.push({
        key: 'revista',
        cor: 'bg-primary',
        rotulo: 'Nova edição:',
        texto: `${revista.title} já está disponível.`,
        href: `/plataforma/revista/${revista.id}`,
      })
    if (cat.courses.length > 0)
      itens.push({
        key: 'curso',
        cor: 'bg-primary',
        rotulo: 'Novo curso:',
        texto: `${cat.courses[0].title}.`,
        href: `/plataforma/curso/${cat.courses[0].id}`,
      })
    if (cat.documentaries.length > 0)
      itens.push({
        key: 'doc',
        cor: 'bg-muted-foreground/40',
        rotulo: 'Documentário:',
        texto: `${cat.documentaries[0].title}.`,
        href: '/plataforma/documentarios',
      })
    if (mentorships.length > 0)
      itens.push({
        key: 'mentoria',
        cor: 'bg-success',
        rotulo: 'Mentoria:',
        texto: `${mentorships[0].title} — agende sua sessão.`,
        href: '/plataforma/minhas-mentorias',
      })
    return itens
  }, [revista, cat.courses, cat.documentaries, mentorships])

  return {
    user,
    tier,
    // Expostos para o Dashboard reusar os MESMOS dados (sem segunda busca):
    // cat alimenta os cartões de módulo e as seções; access, as regras de
    // acesso das seções; mentorships, o Quadro de Avisos.
    cat,
    access,
    mentorships,
    temDescontoMentoria,
    ehMentorOuAdmin,
    carregando: cat.loading || carregandoAula,
    emAndamento,
    revista,
    numeros,
    mural,
  }
}

export function urlArquivo(
  item: { id?: string; collectionId?: string } | null | undefined,
  arquivo?: string,
) {
  if (!item || !arquivo || !item.collectionId || !item.id) return undefined
  return pb.files.getUrl(item as any, arquivo)
}
