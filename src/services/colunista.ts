import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// Colunista — passos 2 e 3. Tudo o que "Minha coluna" e o editor do artigo
// precisam do backend:
//  - estado do termo (PDF configurado no admin + aceite do usuário)
//  - aceite do termo (grava columnist_terms_accepted_at no PRÓPRIO usuário)
//  - rascunhos (cria em column_articles com author = usuário logado)
//  - lista dos artigos do autor, com URL do PDF do termo já resolvida
//  - passo 3: buscar/salvar um artigo, enviar para revisão e excluir rascunho
// O backend valida as regras (migrações 0193/0194); aqui só seguimos o caminho
// feliz. Nenhuma tela toca fliphtml5_link nem articles (fluxos antigos).
// ---------------------------------------------------------------------------

export type ColumnArticle = {
  id: string
  author: string
  title: string
  summary: string
  body: string
  cover: string
  status: string
  editor_notes: string
  edition: string
  submitted_at: string
  created: string
  updated: string
  cover_url?: string
  expand?: { author?: { name?: string } }
}

export type EstadoTermo = {
  aceito: boolean
  pdfUrl: string | null
}

const RESUMO_MAX = 300
const TITULO_MAX = 300

function fileUrl(rec: unknown, filename: string): string {
  if (!filename) return ''
  try {
    return pb.files.getUrl(rec as never, filename, {})
  } catch {
    return ''
  }
}

/** URL pública da capa de um artigo ('' quando não tem capa). */
export function coverUrl(artigo: ColumnArticle): string {
  if (artigo?.cover_url) return artigo.cover_url
  if (!artigo?.cover) return ''
  return fileUrl(artigo, artigo.cover)
}

/** Normaliza o registro bruto do PocketBase para o tipo ColumnArticle. */
export function normalizarArtigo(rec: Record<string, unknown>): ColumnArticle {
  const cover = String(rec.cover || '')
  const a: ColumnArticle = {
    id: String(rec.id || ''),
    author: String(rec.author || ''),
    title: String(rec.title || ''),
    summary: String(rec.summary || '').slice(0, RESUMO_MAX),
    body: String(rec.body || ''),
    cover,
    status: String(rec.status || 'rascunho'),
    editor_notes: String(rec.editor_notes || ''),
    edition: String(rec.edition || ''),
    submitted_at: String(rec.submitted_at || ''),
    created: String(rec.created || ''),
    updated: String(rec.updated || ''),
  }
  a.cover_url = coverUrl(a)
  return a
}

function uid(): string {
  const u = pb.authStore.record as unknown as { id?: string } | undefined
  return String(u?.id || '')
}

// GET estado do termo: lê columnist_term (PDF do termo) e o próprio usuário
// (columnist_terms_accepted_at). Erros de leitura caem para "não aceito".
export async function getEstadoTermo(): Promise<EstadoTermo> {
  if (!uid()) throw new Error('Usuário não autenticado')

  let aceito = false
  try {
    const rec = await pb.collection('users').getOne<Record<string, unknown>>(uid())
    aceito = !!rec?.columnist_terms_accepted_at
  } catch {
    aceito = false
  }

  let pdfUrl: string | null = null
  try {
    const res = await pb.collection('columnist_term').getList<Record<string, unknown>>(1, 1)
    const s = res.items?.[0]
    const pdf = s ? String((s as Record<string, unknown>).term_pdf || '') : ''
    if (s && pdf) pdfUrl = fileUrl(s, pdf) || null
  } catch {
    pdfUrl = null
  }

  return { aceito, pdfUrl }
}

// Grava a data atual em columnist_terms_accepted_at do próprio usuário.
export async function aceitarTermo(): Promise<void> {
  if (!uid()) throw new Error('Usuário não autenticado')
  await pb.collection('users').update(uid(), {
    columnist_terms_accepted_at: new Date().toISOString(),
  })
}

// Cria um rascunho vazio (author = usuário logado, ou o colunista informado
// quando quem cria é o assistente — passo 2B) e devolve o artigo criado.
export async function criarRascunho(authorId?: string): Promise<ColumnArticle> {
  if (!uid()) throw new Error('Usuário não autenticado')
  const rec = await pb.collection('column_articles').create<Record<string, unknown>>({
    title: 'Sem título',
    author: authorId || uid(),
    status: 'rascunho',
  })
  return normalizarArtigo(rec as Record<string, unknown>)
}

// Lista os artigos do autor (padrão: o usuário logado; o assistente passa o id
// do colunista — as regras da 0193/0219 já limitam a dono/admin/assistente).
export async function listarMeusArtigos(authorId?: string): Promise<ColumnArticle[]> {
  if (!uid()) throw new Error('Usuário não autenticado')
  const autor = authorId || uid()
  const res = await pb.collection('column_articles').getList<Record<string, unknown>>(1, 100, {
    filter: `author = "${autor}"`,
    sort: '-created',
  })
  return (res.items || []).map((r) => normalizarArtigo(r as Record<string, unknown>))
}

// Busca UM artigo do próprio autor (a regra da 0193 já nega o dos outros).
export async function getArtigo(id: string): Promise<ColumnArticle> {
  const rec = await pb.collection('column_articles').getOne<Record<string, unknown>>(id)
  return normalizarArtigo(rec as Record<string, unknown>)
}

// Salva título/resumo/corpo — e a capa, quando há arquivo novo (upload via
// FormData, campo file cover da 0193). Update só vale em rascunho/devolvido.
export async function salvarArtigo(
  id: string,
  dados: { title: string; summary: string; body: string; coverFile?: File | null },
): Promise<ColumnArticle> {
  let payload: Record<string, unknown> | FormData = {
    title: dados.title.slice(0, TITULO_MAX),
    summary: dados.summary.slice(0, RESUMO_MAX),
    body: dados.body,
  }
  if (dados.coverFile) {
    const fd = new FormData()
    fd.append('title', dados.title.slice(0, TITULO_MAX))
    fd.append('summary', dados.summary.slice(0, RESUMO_MAX))
    fd.append('body', dados.body)
    fd.append('cover', dados.coverFile)
    payload = fd
  }
  const rec = await pb.collection('column_articles').update<Record<string, unknown>>(id, payload)
  return normalizarArtigo(rec as Record<string, unknown>)
}

// Envia para revisão: grava status=enviado + submitted_at no artigo.
export async function enviarParaRevisao(id: string): Promise<ColumnArticle> {
  const rec = await pb.collection('column_articles').update<Record<string, unknown>>(id, {
    status: 'enviado',
    submitted_at: new Date().toISOString(),
  })
  return normalizarArtigo(rec as Record<string, unknown>)
}

// Exclui um rascunho do próprio autor (a regra da 0193 já nega o dos outros).
export async function excluirArtigo(id: string): Promise<void> {
  await pb.collection('column_articles').delete(id)
}
