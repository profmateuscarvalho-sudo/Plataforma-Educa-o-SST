import { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { MentorshipBooking } from '@/types'

// ---------------------------------------------------------------------------
// "Minhas mentorias" — bookings do usuário logado (mentorship_bookings).
// A API rule da coleção já restringe list/view ao dono (ou admin), então
// basta pedir a coleção com o token do authStore. O meet_link só chega
// preenchido quando a reserva está confirmada (access_guard do backend).
// ---------------------------------------------------------------------------

export type BookingViewStatus =
  | 'confirmada'
  | 'reservado'
  | 'cancelada'
  | 'realizada'
  | 'nao_compareceu'

/** Próximas = confirmadas/reservadas ainda não começaram; resto = realizadas. */
export type SessoesAgrupadas = {
  proximas: MentorshipBooking[]
  realizadas: MentorshipBooking[]
}

/** Usa o campo correto do link: meet_link (novo fluxo Meet) com fallback para meeting_link. */
export function getBookingMeetLink(b: MentorshipBooking): string {
  return String(b.meet_link || b.meeting_link || '').trim()
}

export function useMinhasMentorias() {
  const [bookings, setBookings] = useState<MentorshipBooking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchBookings = async () => {
    if (!pb.authStore.record?.id) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await pb.collection('mentorship_bookings').getList<MentorshipBooking>(1, 200, {
        sort: 'start_at',
        expand: 'mentor,mentorship',
      })
      setBookings(res.items)
    } catch (e) {
      console.error('Falha ao carregar minhas mentorias:', e)
      setError('Não foi possível carregar suas mentorias. Tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchBookings()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pb.authStore.record?.id])

  const agrupadas = useMemo<SessoesAgrupadas>(() => {
    const now = Date.now()
    const proximas: MentorshipBooking[] = []
    const realizadas: MentorshipBooking[] = []
    for (const b of bookings) {
      const status = String(b.status)
      if (status === 'cancelado' || status === 'cancelada') {
        realizadas.push(b)
        continue
      }
      const startMs = new Date(b.start_at).getTime()
      if (Number.isNaN(startMs)) continue
      if ((status === 'confirmado' || status === 'reservado') && startMs >= now) {
        proximas.push(b)
      } else {
        // concluido, nao_compareceu ou sessão que já passou
        realizadas.push(b)
      }
    }
    proximas.sort((a, b2) => new Date(a.start_at).getTime() - new Date(b2.start_at).getTime())
    realizadas.sort((a, b2) => new Date(b2.start_at).getTime() - new Date(a.start_at).getTime())
    return { proximas, realizadas }
  }, [bookings])

  return {
    bookings,
    proximas: agrupadas.proximas,
    realizadas: agrupadas.realizadas,
    loading,
    error,
    refetch: fetchBookings,
  }
}
