// Hook de dados do mockup "Veja por dentro" da /assinar: busca do BANCO REAL
// (mesmo padrão do leque de capas — leitura anônima) os itens que o Mural
// mostra. Nada de títulos inventados: se o banco não tem o item, ele não
// aparece. O usuário continua fictício ("Ana", plano Prata) — só o conteúdo
// (revista, cursos, mentorias, documentários, simulados) é de verdade.
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { getCourses } from '@/services/courses'
import { getMentorships } from '@/services/mentorships'
import { getDocProjects } from '@/services/doc_projects'
import { getSimulados } from '@/services/simulados'
import type { Course, DocProject, Magazine, Mentorship, Simulado } from '@/types'
import type { HubMiniStat } from '@/components/hub/HubGreeting'

// Copia local de MuralItem (useHubData não exporta o tipo).
export interface MuralItem {
  key: string
  tipo: 'revista' | 'curso' | 'documentario' | 'mentoria' | 'aula-ao-vivo'
  titulo: string
  /** data real do item (ISO) — alimenta o tempo relativo */
  data: string
  href: string
  capaUrl?: string
}

export function urlArquivo(
  item: { id?: string; collectionId?: string } | null | undefined,
  arquivo?: string,
) {
  if (!item || !arquivo || !item.collectionId || !item.id) return undefined
  return pb.files.getUrl(item as any, arquivo)
}

export interface DadosMockup {
  revista: Magazine | null
  /** Nº de edições publicadas (pílula "36 edições no acervo" da Ana). */
  totalEdicoes: number
  /** Primeiro curso real do banco (título no Mural). */
  curso: Course | null
  /** Primeira mentoria real ativa do banco (título no Mural). */
  mentoria: Mentorship | null
  /** Primeiro documentário real do banco (título no Mural). */
  documentario: DocProject | null
  /** Simulado ativo mais recente (linha de status do card "Simulados"). */
  simulado: Simulado | null
  /** Itens do Mural na ordem do Hub (mais recente primeiro). */
  mural: MuralItem[]
  /** Pílulas da saudação — números REAIS do acervo (mesmos rótulos do Hub). */
  numeros: HubMiniStat[]
  carregando: boolean
}

export function useDadosMockup(): DadosMockup {
  const [magazines, setMagazines] = useState<Magazine[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [mentorships, setMentorships] = useState<Mentorship[]>([])
  const [documentaries, setDocumentaries] = useState<DocProject[]>([])
  const [simulados, setSimulados] = useState<Simulado[]>([])
  const [carregando, setCarregando] = useState(true)

  // A página /assinar é pública: as regras de API de magazines/courses/
  // mentorships/doc_projects/simulados permitem list anônimo (igual ao leque
  // de capas, que já lia magazines direto).
  useEffect(() => {
    let ativo = true
    Promise.all([
      pb
        .collection('magazines')
        .getFullList<Magazine>({ sort: '-created' })
        .catch(() => []),
      getCourses().catch(() => []),
      getMentorships().catch(() => []),
      getDocProjects().catch(() => []),
      getSimulados(true).catch(() => []),
    ]).then(([mags, curs, ment, docs, sims]) => {
      if (!ativo) return
      setMagazines(mags as Magazine[])
      setCourses(curs as Course[])
      setMentorships((ment as Mentorship[]).filter((x) => x.active !== false))
      setDocumentaries(docs as DocProject[])
      setSimulados(sims as Simulado[])
      setCarregando(false)
    })
    return () => {
      ativo = false
    }
  }, [])

  // Mesma regra do useHubData: is_featured primeiro, depois -created.
  const revista = magazines.length
    ? [...magazines].sort(
        (a, b) =>
          (a.is_featured === b.is_featured ? 0 : a.is_featured ? -1 : 1) ||
          (b.created || '').localeCompare(a.created || ''),
      )[0]
    : null

  const mural: MuralItem[] = []
  if (revista)
    mural.push({
      key: 'revista',
      tipo: 'revista',
      titulo: revista.title,
      data: (revista as any).created || '',
      capaUrl: revista.thumbnail ? pb.files.getUrl(revista, revista.thumbnail) : undefined,
      href: '#',
    })
  if (courses[0])
    mural.push({
      key: 'curso',
      tipo: 'curso',
      titulo: courses[0].title,
      data: (courses[0] as any).created || '',
      href: '#',
    })
  if (documentaries[0])
    mural.push({
      key: 'doc',
      tipo: 'documentario',
      titulo: documentaries[0].title,
      data: (documentaries[0] as any).created || '',
      href: '#',
    })
  if (mentorships[0])
    mural.push({
      key: 'mentoria',
      tipo: 'mentoria',
      titulo: mentorships[0].title,
      data: (mentorships[0] as any).created || '',
      href: '#',
    })
  mural.sort((a, b) => (b.data || '').localeCompare(a.data || ''))

  const numeros: HubMiniStat[] = []
  if (courses.length > 0)
    numeros.push({ valor: String(courses.length), rotulo: 'cursos completos' })
  if (magazines.length > 0)
    numeros.push({ valor: String(magazines.length), rotulo: 'edições no acervo' })
  if (mentorships.length > 0)
    numeros.push({ valor: String(mentorships.length), rotulo: 'mentorias' })

  return {
    revista,
    totalEdicoes: magazines.length,
    curso: courses[0] || null,
    mentoria: mentorships[0] || null,
    documentario: documentaries[0] || null,
    simulado: simulados[0] || null,
    mural,
    numeros,
    carregando,
  }
}
