// Meus assistentes (colunista) — cliente das rotas server-side
//   POST   /backend/v1/colunista/assistentes          {email, columnist_id?}
//   DELETE /backend/v1/colunista/assistentes/:id
//   GET    /backend/v1/colunista/assistentes?columnist_id=
// (pocketbase/hooks/columnist_assistentes.js). O colunista logado age por si
// (sem columnist_id); o admin envia columnist_id. A autenticação é o mesmo
// token pb.send — os erros do backend já chegam em português no corpo
// (message/error) e são relançados como Error com esse texto.
import pb from '@/lib/pocketbase/client'

export interface AssistenteVinculo {
  id: string
  active: boolean
  created: string
  assistant: {
    name: string
    email: string
  }
}

/** Extrai a mensagem em português do corpo do erro (message/error do JSON). */
export function mensagemDeErro(err: unknown): string {
  const e = err as {
    response?: { message?: string; error?: string; data?: { message?: string } }
    message?: string
  }
  const corpo = e?.response ?? e
  return (
    (corpo as { message?: string; error?: string })?.message ||
    (corpo as { error?: string })?.error ||
    e?.message ||
    'Erro inesperado. Tente novamente.'
  )
}

/** Lista os assistentes do colunista logado (ou do columnist_id, para admin). */
export async function listarAssistentes(columnistId?: string): Promise<AssistenteVinculo[]> {
  const qs = columnistId ? `?columnist_id=${encodeURIComponent(columnistId)}` : ''
  const res = await pb.send<{ items: AssistenteVinculo[] }>(
    `/backend/v1/colunista/assistentes${qs}`,
    { method: 'GET' },
  )
  return res.items || []
}

/** Vincula um assistente por e-mail. Admin envia columnistId; colunista não. */
export async function adicionarAssistente(email: string, columnistId?: string): Promise<void> {
  const body: Record<string, string> = { email: email.trim() }
  if (columnistId) body.columnist_id = columnistId
  try {
    await pb.send('/backend/v1/colunista/assistentes', { method: 'POST', body })
  } catch (err) {
    throw new Error(mensagemDeErro(err))
  }
}

/** Desativa o vínculo (o backend marca active=false; não apaga). */
export async function removerAssistente(vinculoId: string): Promise<void> {
  try {
    await pb.send(`/backend/v1/colunista/assistentes/${encodeURIComponent(vinculoId)}`, {
      method: 'DELETE',
    })
  } catch (err) {
    throw new Error(mensagemDeErro(err))
  }
}
