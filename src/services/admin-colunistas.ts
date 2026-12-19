import pb from '@/lib/pocketbase/client'
import { User } from '@/types'

// ---------------------------------------------------------------------------
// ADMIN > Colunistas (passo 4A, metade frontend).
// Lista usuários colunistas (columnist=true), adiciona/edita/remove — grava
// direto na coleção users (columnist, column_name); as regras do backend
// (migração 0195/0196) já permitem o admin atualizar qualquer usuário.
// A contagem de artigos por autor vem de column_articles com expand do autor.
// ---------------------------------------------------------------------------

export type ColunistaAdmin = {
  id: string
  name: string
  email: string
  column_name: string
  columnist_terms_accepted_at: string | null
  avatar?: string
  totalArtigos: number
}

const REGRA_COLUNISTA = 'columnist = true'

export function errMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const m = (err as { message?: unknown }).message
    if (typeof m === 'string') return m
  }
  return 'Erro inesperado'
}

/** Normaliza o registro bruto do PocketBase (users) para ColunistaAdmin. */
function normalizar(rec: Record<string, unknown>, totalArtigos: number): ColunistaAdmin {
  const aceite = rec.columnist_terms_accepted_at
  return {
    id: String(rec.id || ''),
    name: String(rec.name || ''),
    email: String(rec.email || ''),
    column_name: String(rec.column_name || ''),
    columnist_terms_accepted_at: aceite ? String(aceite) : null,
    avatar: String(rec.avatar || ''),
    totalArtigos,
  }
}

/**
 * Lista colunistas (columnist=true), com busca por nome/e-mail.
 * A contagem de artigos vem de column_articles agrupado por author (a relação
 * guarda o id do autor; agrupamos no cliente porque a lista de colunistas é
 * pequena — dezenas, não milhares).
 */
export async function listarColunistas(busca = ''): Promise<ColunistaAdmin[]> {
  const q = busca.trim().replace(/["\\]/g, '')
  let filtro = REGRA_COLUNISTA
  if (q) {
    filtro = `${REGRA_COLUNISTA} && (name ~ "${q}" || email ~ "${q}" || column_name ~ "${q}")`
  }

  // Contagem de artigos por autor (uma única chamada — a base é pequena).
  const artigos = await pb
    .collection('column_articles')
    .getFullList<Record<string, unknown>>({ filter: '', fields: 'author' })
  const contagem = new Map<string, number>()
  for (const a of artigos) {
    const autor = String((a as Record<string, unknown>).author || '')
    if (autor) contagem.set(autor, (contagem.get(autor) || 0) + 1)
  }

  const res = await pb.collection('users').getList<Record<string, unknown>>(1, 200, {
    filter: filtro,
    sort: 'column_name',
  })
  return (res.items || []).map((r) =>
    normalizar(
      r as Record<string, unknown>,
      contagem.get(String((r as Record<string, unknown>).id)) || 0,
    ),
  )
}

/** Busca usuários NÃO colunistas por nome/e-mail — para o dialog "Adicionar". */
export async function buscarNaoColunistas(busca: string): Promise<User[]> {
  const q = busca.trim().replace(/["\\]/g, '')
  let filtro = "columnist != true && role != 'admin'"
  if (q) {
    filtro = `${filtro} && (name ~ "${q}" || email ~ "${q}")`
  }
  const res = await pb.collection('users').getList<User>(1, 20, { filter: filtro, sort: 'name' })
  return res.items || []
}

/** Marca columnist=true num usuário e define o nome da coluna. */
export async function adicionarColunista(userId: string, columnName: string): Promise<void> {
  if (!columnName.trim()) throw new Error('Informe o nome da coluna')
  await pb.collection('users').update(userId, {
    columnist: true,
    column_name: columnName.trim(),
  })
}

/** Renomeia o nome da coluna de um colunista. */
export async function renomearColuna(userId: string, columnName: string): Promise<void> {
  if (!columnName.trim()) throw new Error('Informe o nome da coluna')
  await pb.collection('users').update(userId, {
    column_name: columnName.trim(),
  })
}

/** Remove o colunista (columnist=false); mantém o column_name para histórico. */
export async function removerColunista(userId: string): Promise<void> {
  await pb.collection('users').update(userId, { columnist: false })
}
