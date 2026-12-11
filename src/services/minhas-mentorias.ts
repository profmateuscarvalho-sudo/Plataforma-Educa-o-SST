import pb from '@/lib/pocketbase/client'
import { MentorshipBooking } from '@/types'

// Chamadas às rotas de mentorado da Mentoria Meet — sempre pb.send com o
// token do authStore (mesmo padrão de agent.ts / mentor-schedule.ts).

/** POST /backend/v1/mentorias/cancelar — cancela a própria reserva. */
export const cancelarMentoria = async (bookingId: string): Promise<{ ok: boolean }> => {
  return await pb.send<{ ok: boolean }>('/backend/v1/mentorias/cancelar', {
    method: 'POST',
    body: { booking_id: bookingId },
  })
}

/** POST /backend/v1/mentorias/reagendar — troca o slot mantendo o mesmo meet_link.
 *  O frontend NUNCA lê mentorship_slots (regra admin-only): envia date+time no
 *  fuso de Brasília e o SERVIDOR resolve o slot — mesmo padrão da rota reservar. */
export const reagendarMentoria = async (
  bookingId: string,
  novo: { date: string; time: string; mentorshipId: string },
): Promise<{ ok: boolean }> => {
  return await pb.send<{ ok: boolean }>('/backend/v1/mentorias/reagendar', {
    method: 'POST',
    body: {
      booking_id: bookingId,
      date: novo.date,
      time: novo.time,
      mentorship_id: novo.mentorshipId,
    },
  })
}

/** Extrai a mensagem amigável do servidor de um erro do PocketBase/pb.send. */
export function extrairMensagemErro(err: unknown): string {
  const anyErr = err as {
    response?: { message?: string }
    message?: string
    data?: { message?: string }
  }
  return (
    anyErr?.response?.message ||
    anyErr?.data?.message ||
    anyErr?.message ||
    'Não foi possível concluir a operação. Tente novamente.'
  )
}

export type { MentorshipBooking }
