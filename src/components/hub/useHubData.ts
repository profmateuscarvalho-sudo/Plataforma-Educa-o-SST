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
  /** Todas as aulas concluídas → o card mostra "Revisar curso". */
  concluido?: boolean
}

export interface MuralItem {
  key: string
  /** tipo do item no Mural v2 (define ícone/etiqueta/cores) */
  tipo: 'revista' | 'curso' | 'documentario' | 'mentoria' | 'aula-ao-vivo'
  titulo: string
  /** data real do item (ISO) — alimenta o tempo relativo */
  data: string
  href: string
  capaUrl?: string
}

export function useHubData() {
  const { user } = useAuth()
  const access = useStudentAccess()
  const cat = useStudentCatalog()
  const guardMentor = useIsMentorOrAdmin()
  const [mentorships, setMentorships] = useState<Mentorship[]>([])
  const [emAndamento, setEmAndamento] = useState<CursoEmAndamento | null>(null)
  const [carregandoAula, setCarregandoAula] = useState(true)
  // Marca a primeira conclusão do cálculo do curso em andamento: a partir daí o
  // Hub nunca mais troca a tela inteira por "Carregando...".
  const [primeiraAulaCalculada, setPrimeiraAulaCalculada] = useState(false)

  const tier = access.activeTier === 'none' ? 'free' : access.activeTier
  const ehMentorOuAdmin = Boolean(
    !guardMentor.loading &&
    guardMentor.user &&
    (guardMentor.user.isAdmin || guardMentor.user.isMentor),
  )

  // Acesso Prata/Ouro: mesmo bloqueio por contract_end_date já resolvido em access.activeTier.
  const temDescontoMentoria = access.hasMentorshipDiscount()

  // Depende de user?.id (não do objeto user): o SDK renova o objeto e a
  // referência muda, o que re-disparava a busca — fonte das piscadas.
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    getMentorships()
      .then(setMentorships)
      .catch(() => {})
  }, [userId])

  // Último curso em andamento: o mais recente que o aluno pode acessar e que
  // tem aulas — incluindo o 100% concluído, que vira "Revisar curso".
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
      setPrimeiraAulaCalculada(true)
      return
    }
    ;(async () => {
      try {
        const comps = await pb
          .collection('lesson_completions')
          .getFullList({ filter: `user="${user.id}"` })
          .catch(() => [])
        const feitas = new Set((comps as any[]).map((c) => c.lesson))
        let cursoInacabado: CursoEmAndamento | null = null
        let cursoConcluido: CursoEmAndamento | null = null
        for (const course of candidatos) {
          const [mods, aulas] = await Promise.all([
            getCourseModules(course.id).catch(() => [] as Module[]),
            getCourseLessons(course.id).catch(() => [] as Lesson[]),
          ])
          if (!vivo) return
          if (aulas.length === 0) continue
          // Ordem de estudo = módulos por order, aulas por order DENTRO do
          // módulo (mesma ordem da página da aula, não a ordenação plana
          // order,created do serviço).
          const modsOrdenados = [...mods].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
          const aulasOrdenadas = modsOrdenados.flatMap((m) =>
            aulas.filter((a) => a.module === m.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
          )
          const restantes = aulasOrdenadas.filter((a) => !feitas.has(a.id))
          const pct = Math.round(
            ((aulasOrdenadas.length - restantes.length) / aulasOrdenadas.length) * 100,
          )
          if (restantes.length === 0) {
            // 100% concluído: guarda o 1º desses para "Revisar curso" e segue
            // procurando um curso com aula pendente mais recente.
            if (!cursoConcluido)
              cursoConcluido = {
                course,
                modulo: modsOrdenados[0] || null,
                aula: aulasOrdenadas[0] || null,
                aulaIndex: 1,
                totalAulas: aulasOrdenadas.length,
                pct,
                concluido: true,
              }
            continue
          }
          const aula = restantes[0]
          cursoInacabado = {
            course,
            modulo: mods.find((m) => m.id === aula.module) || null,
            aula,
            aulaIndex: aulasOrdenadas.indexOf(aula) + 1,
            totalAulas: aulasOrdenadas.length,
            pct,
            concluido: false,
          }
          break
        }
        // Primeiro prefere um curso com aula pendente; sem nenhum, o curso
        // 100% concluído (o botão vira "Revisar curso").
        setEmAndamento(cursoInacabado || cursoConcluido)
      } finally {
        if (vivo) {
          setCarregandoAula(false)
          setPrimeiraAulaCalculada(true)
        }
      }
    })()
    return () => {
      vivo = false
    }
  }, [user?.id, cat.loading, cat.courses])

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

  // Mural: novidades reais do sistema com data e tipo (v2). Sem dados, o
  // bloco é escondido. A capa só existe para revista (miniatura no destaque).
  const mural = useMemo<MuralItem[]>(() => {
    const itens: MuralItem[] = []
    if (revista)
      itens.push({
        key: 'revista',
        tipo: 'revista',
        titulo: revista.title,
        data: (revista as any).created || '',
        capaUrl: revista.thumbnail ? pb.files.getUrl(revista, revista.thumbnail) : undefined,
        href: `/plataforma/revista/${revista.id}`,
      })
    if (cat.courses.length > 0)
      itens.push({
        key: 'curso',
        tipo: 'curso',
        titulo: cat.courses[0].title,
        data: (cat.courses[0] as any).created || '',
        href: `/plataforma/curso/${cat.courses[0].id}`,
      })
    if (cat.documentaries.length > 0)
      itens.push({
        key: 'doc',
        tipo: 'documentario',
        titulo: cat.documentaries[0].title,
        data: (cat.documentaries[0] as any).created || '',
        href: '/plataforma/documentarios',
      })
    if (mentorships.length > 0)
      itens.push({
        key: 'mentoria',
        tipo: 'mentoria',
        titulo: mentorships[0].title,
        data: (mentorships[0] as any).created || '',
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
    // true após a primeira carga concluída — com ele o Dashboard distingue
    // primeira carga (pode mostrar "Carregando...") de re-visita (não pode).
    jaCarregou: primeiraAulaCalculada,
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
