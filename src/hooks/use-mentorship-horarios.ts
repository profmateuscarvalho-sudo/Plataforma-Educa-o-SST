import { useCallback, useEffect, useState } from 'react'
import { BACKEND_URL } from '@/lib/constants'
import { MentorshipHorarios } from '@/types'

// Busca os horários livres de uma mentoria na rota PÚBLICA do backend
// (GET /backend/v1/mentorias/{id}/horarios?mes=AAAA-MM). Sem credencial: a rota
// é anônima e devolve só data/hora/duração/preço — nunca dados de quem reservou.
export function useMentorshipHorarios(mentorshipId: string | null) {
  const [horarios, setHorarios] = useState<MentorshipHorarios | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchMes = useCallback(
    async (mes?: string) => {
      if (!mentorshipId) return
      setLoading(true)
      setError(null)
      try {
        const url =
          `${BACKEND_URL}/backend/v1/mentorias/${encodeURIComponent(mentorshipId)}/horarios` +
          (mes ? `?mes=${encodeURIComponent(mes)}` : '')
        // fetch direto e SEM credenciais: leitura pública, anônima
        const res = await fetch(url, { headers: { Accept: 'application/json' } })
        const data = await res.json().catch(() => null)
        if (!res.ok) {
          setError((data && data.error) || 'Não foi possível carregar os horários.')
          setHorarios(null)
          return
        }
        setHorarios(data as MentorshipHorarios)
      } catch {
        setError('Não foi possível carregar os horários. Tente novamente mais tarde.')
        setHorarios(null)
      } finally {
        setLoading(false)
      }
    },
    [mentorshipId],
  )

  useEffect(() => {
    fetchMes()
  }, [fetchMes])

  return { horarios, loading, error, fetchMes }
}
