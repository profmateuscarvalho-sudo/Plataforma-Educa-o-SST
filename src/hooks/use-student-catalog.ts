import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { getCourses } from '@/services/courses'
import { getMagazines } from '@/services/magazines'
import { getMentorships } from '@/services/mentorships'
import { getSimulados } from '@/services/simulados'
import { getDocProjects } from '@/services/doc_projects'
import { getSubscriptionPlans } from '@/services/subscription-plans'
import { getCompletions } from '@/services/student'
import {
  Course,
  Magazine,
  Mentorship,
  Simulado,
  DocProject,
  SubscriptionPlan,
  LessonCompletion,
} from '@/types'

import { useTranslation } from 'react-i18next'

export interface CatalogoSnapshot {
  courses: Course[]
  magazines: Magazine[]
  mentorships: Mentorship[]
  simulados: Simulado[]
  documentaries: DocProject[]
  plans: SubscriptionPlan[]
  completions: LessonCompletion[]
}

// Cache em memória por user.id + idioma: voltar ao Hub não refaz a tela de
// "Carregando..." — o snapshot entra na hora e a busca atualiza por baixo.
const cache = new Map<string, CatalogoSnapshot>()

export function useStudentCatalog() {
  const { user } = useAuth()
  const { i18n } = useTranslation()
  const currentLang = i18n.language?.startsWith('es') ? 'es' : 'pt-BR'
  const cacheKey = user ? `${user.id}|${currentLang}` : ''

  // Primeiro render já parte do snapshot em cache (se houver): assim
  // `loading` fica false e o Hub renderiza o conteúdo imediatamente.
  const [snapshot, setSnapshot] = useState<CatalogoSnapshot | null>(() =>
    cacheKey ? (cache.get(cacheKey) ?? null) : null,
  )
  const [jaCarregou, setJaCarregou] = useState(() => Boolean(snapshot))

  useEffect(() => {
    if (!user) return
    // Troca de user/idioma: se já existe cache para a nova chave, mostra na
    // hora e só atualiza em segundo plano.
    setSnapshot(cache.get(cacheKey) ?? null)
    let vivo = true
    Promise.all([
      getCourses().catch(() => []),
      getMagazines({ language: currentLang }).catch(() => []),
      getMentorships().catch(() => []),
      getSimulados(true).catch(() => []),
      getDocProjects().catch(() => []),
      getSubscriptionPlans().catch(() => []),
      getCompletions(user.id).catch(() => []),
    ]).then(([c, m, men, s, d, p, comp]) => {
      if (!vivo) return
      const novo: CatalogoSnapshot = {
        courses: c as Course[],
        magazines: m as Magazine[],
        mentorships: men as Mentorship[],
        simulados: s as Simulado[],
        documentaries: d as DocProject[],
        plans: p as SubscriptionPlan[],
        completions: comp as LessonCompletion[],
      }
      cache.set(cacheKey, novo)
      setSnapshot(novo)
      setJaCarregou(true)
    })
    return () => {
      vivo = false
    }
  }, [user?.id, currentLang])

  return {
    ...(snapshot ?? {
      courses: [] as Course[],
      magazines: [] as Magazine[],
      mentorships: [] as Mentorship[],
      simulados: [] as Simulado[],
      documentaries: [] as DocProject[],
      plans: [] as SubscriptionPlan[],
      completions: [] as LessonCompletion[],
    }),
    // loading true só na PRIMEIRA carga (sem cache); nas seguintes o conteúdo
    // já vem do cache e a atualização acontece por baixo.
    loading: !snapshot,
  }
}
