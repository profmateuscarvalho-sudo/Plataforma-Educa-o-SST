import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// ADMIN > Colunistas — passo 4B (aba "Artigos"). Lê e atualiza a coleção
// column_articles (migração 0193). A regra update da coleção já dá poder
// total ao admin, então aqui o admin grava direto no registro — sem hook.
// Rascunhos ficam fora da lista por padrão (regra de negócio do passo 4B).
// ---------------------------------------------------------------------------

export type ArtigoAdmin = {
  id: string
  author: string
  authorName: string
  columnName: string
  title: string
  summary: string
  body: string
  cover: string
  status: string
  editor_notes: string
  edition: string
  submitted_at: string
  published_at: string
  created: string
  updated: string
  cover_url?: string
}

const TITULO_MAX = 300

function fileUrl(rec: unknown, filename: string): string {
  if (!filename) return ''
  try {
    return pb.files.getUrl(rec as never, filename, {})
  } catch {
    return ''
  }
}

function coverUrl(rec: unknown, filename: string): string {
  return fileUrl(rec, filename)
}

/** Normaliza o registro bruto (com expand de author) para ArtigoAdmin. */
function normalizar(rec: Record<string, unknown>): ArtigoAdmin {
  const cover = String(rec.cover || '')
  const authorId = String(rec.author || '')
  const expand = (rec.expand || {}) as Record<string, unknown>
  const autor = expand.author as Record<string, unknown> | undefined
  return {
    id: String(rec.id || ''),
    author: authorId,
    authorName: String(autor?.name || ''),
    columnName: String(autor?.column_name || ''),
    title: String(rec.title || ''),
    summary: String(rec.summary || ''),
    body: String(rec.body || ''),
    cover,
    status: String(rec.status || 'rascunho'),
    editor_notes: String(rec.editor_notes || ''),
    edition: String(rec.edition || ''),
    submitted_at: String(rec.submitted_at || ''),
    published_at: String(rec.published_at || ''),
    created: String(rec.created || ''),
    updated: String(rec.updated || ''),
    cover_url: cover ? coverUrl(rec, cover) : '',
  }
}

export const TODOS_STATUS = ['enviado', 'em_revisao', 'aprovado', 'publicado', 'devolvido'] as const

/**
 * Lista artigos para o admin, mais recentes primeiro (submitted_at; cai para
 * -created quando não tem). Com expand do autor (nome + column_name).
 * Rascunhos só entram quando mostrarRascunhos = true.
 */
export async function listarArtigosAdmin(
  status = '',
  authorId = '',
  mostrarRascunhos = false,
): Promise<ArtigoAdmin[]> {
  const partes: string[] = []
  if (!mostrarRascunhos) partes.push("status != 'rascunho'")
  if (status) partes.push(`status = "${status}"`)
  if (authorId) partes.push(`author = "${authorId}"`)
  const filtro = partes.join(' && ')

  const res = await pb.collection('column_articles').getFullList<Record<string, unknown>>({
    filter: filtro,
    sort: '-submitted_at,-created',
    expand: 'author',
  })
  return (
    (res as unknown as { items?: Record<string, unknown>[] }).items?.map((r) => normalizar(r)) ?? []
  )
}

/** Busca um artigo (com expand do autor) para a tela de leitura. */
export async function getArtigoAdmin(id: string): Promise<ArtigoAdmin> {
  const rec = await pb.collection('column_articles').getOne<Record<string, unknown>>(id, {
    expand: 'author',
  })
  return normalizar(rec as Record<string, unknown>)
}

/** Salva editor_notes (observações para o autor) sem mudar o status. */
export async function salvarNotas(id: string, notas: string): Promise<void> {
  await pb.collection('column_articles').update(id, { editor_notes: notas })
}

/** Muda o status do artigo (e campos extras, ex.: published_at/edition). */
export async function mudarStatus(
  id: string,
  status: string,
  extras: { published_at?: string; edition?: string; editor_notes?: string } = {},
): Promise<ArtigoAdmin> {
  const payload: Record<string, unknown> = { status, ...extras }
  const rec = await pb.collection('column_articles').update<Record<string, unknown>>(id, payload)
  return normalizar(rec as Record<string, unknown>)
}

/** Salva o texto livre de edição (ex.: "Nº 37") sem mudar o status. */
export async function salvarEdicao(id: string, edition: string): Promise<void> {
  await pb.collection('column_articles').update(id, { edition: edition.slice(0, TITULO_MAX) })
}
