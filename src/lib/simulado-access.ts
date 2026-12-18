// Simulados — PARTE B: acesso às rotas custom da Parte A (simulados_guard.js).
// O front NÃO lê mais questões da coleção simulado_questions: tudo passa por
// GET /backend/v1/simulados/status (pública, sem login) e
// GET /backend/v1/simulados/{id}/questions (200 com as questões, ou 403
// "Disponível no Plano Prata" para Free/visitante fora do simulado do mês).
import { useEffect, useState, useCallback } from 'react'
import pb from '@/lib/pocketbase/client'
import type { SimuladoQuestion } from '@/types'

export interface SimuladoStatus {
  monthly_id: string
  monthly_title: string
  level: number
  is_locked: Record<string, boolean>
}

export class SimuladoLockedError extends Error {
  constructor(message = 'Disponível no Plano Prata') {
    super(message)
    this.name = 'SimuladoLockedError'
  }
}

export const getSimuladoStatus = async (): Promise<SimuladoStatus | null> => {
  try {
    return await pb.send('/backend/v1/simulados/status', { method: 'GET' })
  } catch (error) {
    console.error('Erro ao carregar status dos simulados', error)
    return null
  }
}

/** Hook central do status (simulado do mês + mapa is_locked). */
export function useSimuladoStatus() {
  const [status, setStatus] = useState<SimuladoStatus | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    return getSimuladoStatus()
      .then((s) => setStatus(s))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { status, loading, refetch: load }
}

/**
 * Questões de um simulado via rota nova da Parte A. Levanta
 * SimuladoLockedError em 403 (Free/visitante fora do simulado do mês).
 */
export const getSimuladoQuestionsApi = async (simuladoId: string): Promise<SimuladoQuestion[]> => {
  try {
    const res = await pb.send(`/backend/v1/simulados/${simuladoId}/questions`, {
      method: 'GET',
    })
    const items = (res as { items?: SimuladoQuestion[] })?.items
    return Array.isArray(items) ? items : []
  } catch (error: unknown) {
    // PocketBase ClientResponseError: status 403 com { error: "..." }
    const status = (error as { status?: number })?.status
    if (status === 403) {
      throw new SimuladoLockedError()
    }
    throw error
  }
}
