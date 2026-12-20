// Guarda da rota /plataforma/agenda-sst/sugerir: exige login (a página pública
// /agenda-sst manda anônimos para /login?redirect=…, mas um acesso direto à
// URL cai aqui). Redireciona para /login preservando o redirect de volta
// (o próprio Login completa a sugestão de UTMs no link, padrão do site).
import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'

export function AgendaGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) {
    return <Navigate to="/login?redirect=%2Fplataforma%2Fagenda-sst%2Fsugerir" replace />
  }
  return <>{children}</>
}
