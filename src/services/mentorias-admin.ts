import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// Serviços do PAINEL ADMIN DE MENTORIAS (rodada 2b — Mentoria Meet).
// Rotas: GET  /backend/v1/admin/mentorias/sessoes   (lista com filtros)
//        POST /backend/v1/admin/mentorias/gerar-link (recria Meet, idempotente)
// O log_integracao já vem sanitizado do servidor (sem tokens/segredos).
// ---------------------------------------------------------------------------

export interface LogIntegracaoValor {
  [chave: string]: unknown
}

export interface SessaoAdmin {
  id: string
  mentorship_id: string
  title: string
  aluno_nome: string
  mentor_nome: string
  start_at: string
  end_at: string
  status: string
  meet_link: string
  google_event_id: string
  link_status: string
  log_integracao: LogIntegracaoValor[] | LogIntegracaoValor | null
  created: string
  updated: string
}

export interface FiltrosSessoes {
  status?: string
  mentor?: string
  de?: string
  ate?: string
}

/** GET /backend/v1/admin/mentorias/sessoes — lista com filtros. */
export const getSessoesAdmin = async (filtros: FiltrosSessoes): Promise<SessaoAdmin[]> => {
  const params = new URLSearchParams()
  if (filtros.status) params.set('status', filtros.status)
  if (filtros.mentor) params.set('mentor', filtros.mentor)
  if (filtros.de) params.set('de', filtros.de)
  if (filtros.ate) params.set('ate', filtros.ate)
  const qs = params.toString()
  const res = await pb.send<{ ok: boolean; sessoes: SessaoAdmin[] }>(
    '/backend/v1/admin/mentorias/sessoes' + (qs ? '?' + qs : ''),
    { method: 'GET' },
  )
  return res.sessoes || []
}

/** POST /backend/v1/admin/mentorias/gerar-link — idempotente no servidor. */
export const gerarLinkSessao = async (
  bookingId: string,
): Promise<{ ok: boolean; ja_existia: boolean; meet_link: string; link_status: string }> => {
  return pb.send('/backend/v1/admin/mentorias/gerar-link', {
    method: 'POST',
    body: { booking_id: bookingId },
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
