// Colunas que o usuário logado ASSESSORA — cliente da rota server-side
//   GET /backend/v1/colunista/minhas-colunas
// (pocketbase/hooks/columnist_assistentes.js). Devolve os vínculos ATIVOS em
// que o logado é o assistente, com o colunista, o nome da coluna e se o
// colunista já aceitou o termo. Passo 2B: visão do assistente.
import pb from '@/lib/pocketbase/client'

export interface MinhaColunaVinculo {
  id: string
  columnist_id: string
  columnist_name: string
  column_name: string
  /** 'sim' | 'não' — se o COLUNISTA (não o assistente) aceitou o termo. */
  termo_aceito: string
}

/** Colunas assistidas pelo usuário logado ([] quando não assessora ninguém). */
export async function listarMinhasColunas(): Promise<MinhaColunaVinculo[]> {
  try {
    const res = await pb.send<{ ok?: boolean; itens?: MinhaColunaVinculo[] }>(
      '/backend/v1/colunista/minhas-colunas',
      { method: 'GET' },
    )
    return res.itens || []
  } catch {
    // Sem vínculo ou sem sessão, o Hub simplesmente não mostra o card.
    return []
  }
}
