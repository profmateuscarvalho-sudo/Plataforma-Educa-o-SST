import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// Serviços da ÁREA DO MENTOR (rodada 2b — Mentoria Meet).
// Mesmo padrão de minhas-mentorias.ts: sempre pb.send com o token do
// authStore. O servidor resolve a posse (mentor da sessão ou admin).
// ---------------------------------------------------------------------------

/** Sessão do mentor, como devolvida por GET /backend/v1/mentorias/minhas-sessoes. */
export interface SessaoMentor {
  id: string
  mentorship_id: string
  title: string
  mentor_name: string
  aluno_nome: string
  start_at: string
  end_at: string
  status: string
  meet_link: string
  google_event_id: string
  link_status: string
  anotacao: string
  updated: string
}

/** GET /backend/v1/mentorias/minhas-sessoes — próximas + histórico do mentor. */
export const getMinhasSessoes = async (): Promise<SessaoMentor[]> => {
  const res = await pb.send<{ ok: boolean; sessoes: SessaoMentor[] }>(
    '/backend/v1/mentorias/minhas-sessoes',
    { method: 'GET' },
  )
  return res.sessoes || []
}

/** POST /backend/v1/mentorias/anotacao — salva a anotação privada da sessão. */
export const salvarAnotacao = async (bookingId: string, anotacao: string): Promise<void> => {
  await pb.send('/backend/v1/mentorias/anotacao', {
    method: 'POST',
    body: { booking_id: bookingId, anotacao },
  })
}

/** POST /backend/v1/mentorias/status-sessao — marca realizada / não compareceu. */
export const marcarStatusSessao = async (
  bookingId: string,
  resultado: 'realizada' | 'nao_compareceu',
): Promise<void> => {
  await pb.send('/backend/v1/mentorias/status-sessao', {
    method: 'POST',
    body: { booking_id: bookingId, resultado },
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
