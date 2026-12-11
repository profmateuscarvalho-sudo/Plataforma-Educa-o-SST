import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { getMinhasSessoes, SessaoMentor } from '@/services/mentor-area'

// ---------------------------------------------------------------------------
// Hook da ÁREA DO MENTOR: carrega as sessões do mentor logado (rota backend
// /backend/v1/mentorias/minhas-sessoes — a coleção mentorship_bookings só
// expõe list ao dono-aluno/admin, então mentor NÃO usa pb.collection aqui).
// Agrupa em próximas (confirmado/reservado no futuro) e encerradas
// (concluido / nao_compareceu / passou do horário).
// ---------------------------------------------------------------------------

const MIN_ANTES_ENTRADA_MS = 10 * 60 * 1000 // janela do botão Entrar: 10 min antes

export function podeEntrarAgora(s: SessaoMentor, agora: number): boolean {
  const startMs = new Date(s.start_at).getTime()
  const endMs = new Date(s.end_at).getTime()
  return (
    s.status === 'confirmado' &&
    !!s.meet_link &&
    agora >= startMs - MIN_ANTES_ENTRADA_MS &&
    agora < endMs
  )
}

export function useMentorSessoes() {
  const { user } = useAuth()
  const [sessoes, setSessoes] = useState<SessaoMentor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchSessoes = async () => {
    if (!user) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const lista = await getMinhasSessoes()
      setSessoes(lista)
    } catch (e) {
      console.error('Falha ao carregar sessões do mentor:', e)
      setError('Não foi possível carregar suas sessões. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSessoes()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  const agrupadas = useMemo(() => {
    const now = Date.now()
    const proximas: SessaoMentor[] = []
    const encerradas: SessaoMentor[] = []
    for (const s of sessoes) {
      const startMs = new Date(s.start_at).getTime()
      if (s.status === 'reservado' || s.status === 'confirmado') {
        if (startMs >= now) proximas.push(s)
        else encerradas.push(s) // passou e ninguém marcou — pode ser marcada
      } else {
        encerradas.push(s) // concluido | nao_compareceu
      }
    }
    proximas.sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime())
    encerradas.sort((a, b) => new Date(b.start_at).getTime() - new Date(a.start_at).getTime())
    return { proximas, encerradas }
  }, [sessoes])

  return {
    sessoes,
    proximas: agrupadas.proximas,
    encerradas: agrupadas.encerradas,
    loading,
    error,
    refetch: fetchSessoes,
  }
}
