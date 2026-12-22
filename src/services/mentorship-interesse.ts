// Mentorias — INTERESSE (Passo 2, cliente das rotas do backend, passo 1):
//   POST /backend/v1/mentorias/{id}/interesse   {name?, email?, whatsapp?}
//   GET  /backend/v1/admin/mentorias/interessados?mentorship={id}
// Logado, o POST dispensa nome/e-mail (o servidor usa os da conta). Deslogado,
// o modal passa os três campos (whatsapp opcional). Os erros do backend chegam
// em português no corpo (message/error) e são relançados com esse texto.
import pb from '@/lib/pocketbase/client'
import { mensagemDeErro } from '@/services/colunista-assistentes'

export interface InteressePayload {
  name?: string
  email?: string
  /** Opcional; texto livre — o backend limita a 30 caracteres. */
  whatsapp?: string
}

/** Registra o interesse do visitante/usuário numa mentoria sem datas abertas. */
export async function registrarInteresse(
  mentorshipId: string,
  payload: InteressePayload = {},
): Promise<void> {
  try {
    await pb.send(`/backend/v1/mentorias/${encodeURIComponent(mentorshipId)}/interesse`, {
      method: 'POST',
      body: payload,
    })
  } catch (err) {
    throw new Error(mensagemDeErro(err))
  }
}

export interface Interessado {
  id: string
  name: string
  email: string
  whatsapp: string
  created: string
  notified_at: string
}

/** Admin: interessados da mentoria informada (mais recentes primeiro). */
export async function listarInteressados(mentorshipId: string): Promise<Interessado[]> {
  try {
    const res = await pb.send<{ ok: boolean; total: number; itens: Interessado[] }>(
      `/backend/v1/admin/mentorias/interessados?mentorship=${encodeURIComponent(mentorshipId)}`,
      { method: 'GET' },
    )
    return res.itens || []
  } catch (err) {
    throw new Error(mensagemDeErro(err))
  }
}
