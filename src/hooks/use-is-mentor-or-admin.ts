import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// Quem é "mentor" neste projeto: users.role só tem admin|student — mentor é
// quem tem um registro na coleção mentors com mentors.email = e-mail do
// usuário logado (mesma regra casada pelo backend em mentorship_mentor.js).
// ---------------------------------------------------------------------------

export interface MentorGuardState {
  user: { id: string; isMentor: boolean; isAdmin: boolean } | null
  loading: boolean
}

/** true se existe registro em mentors com o e-mail do usuário logado. */
export async function checarEhMentor(email: string): Promise<boolean> {
  const limpo = (email || '').trim().toLowerCase()
  if (!limpo) return false
  try {
    const res = await pb.collection('mentors').getList(1, 1, {
      filter: `email = "${limpo.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`,
    })
    return res.totalItems > 0
  } catch {
    return false
  }
}

/**
 * Guard do card "Agenda do mentor" e da rota /plataforma/agenda-mentor:
 * visível/acessível SOMENTE para mentor (registro em mentors pelo e-mail)
 * ou admin. Aluno comum: loading=false, isMentor=false, isAdmin=false.
 */
export function useIsMentorOrAdmin(): MentorGuardState {
  const { user, loading: authLoading } = useAuth()
  const [state, setState] = useState<MentorGuardState>({ user: null, loading: true })

  useEffect(() => {
    let vivo = true
    if (authLoading) return
    if (!user) {
      setState({ user: null, loading: false })
      return
    }
    const isAdmin = user.role === 'admin'
    if (isAdmin) {
      setState({ user: { id: user.id, isMentor: true, isAdmin: true }, loading: false })
      return
    }
    ;(async () => {
      const isMentor = await checarEhMentor(user.email)
      if (vivo) setState({ user: { id: user.id, isMentor, isAdmin: false }, loading: false })
    })()
    return () => {
      vivo = false
    }
  }, [user?.id, user?.email, user?.role, authLoading])

  return state
}
