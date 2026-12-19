import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// Colunista — passo 2. Tudo o que "Minha coluna" precisa do backend:
//  - estado do termo (PDF configurado no admin + aceite do usuário)
//  - aceite do termo (grava columnist_terms_accepted_at no PRÓPRIO usuário)
//  - rascunhos (cria em column_articles com author = usuário logado)
//  - lista dos artigos do autor, com URL do PDF do termo já resolvida
// O backend valida as regras (0193/0194); aqui só seguimos o caminho feliz.
// ---------------------------------------------------------------------------

export type ColumnArticle = {
  id: string
  title: string
  status: string
  created: string
  updated: string
}

export type EstadoTermo = {
  aceito: boolean
  pdfUrl: string | null
}

const EXPAND_USER = 'author'

function fileUrl(rec: Record<string, unknown>, field: string, filename: string) {
  try {
    return pb.files.getUrl(rec as never, filename, {})
  } catch {
    return ''
  }
}

// GET estado do termo: lê app_settings (PDF do termo) e o próprio usuário
// (columnist_terms_accepted_at). Erros de leitura caem para "não aceito".
export async function getEstadoTermo(): Promise<EstadoTermo> {
  const user = pb.authStore.record as unknown as Record<string, unknown> | undefined
  if (!user?.id) throw new Error('Usuário não autenticado')

  let aceito = false
  try {
    const rec = await pb.collection('users').getOne<Record<string, unknown>>(String(user.id))
    aceito = !!rec?.columnist_terms_accepted_at
  } catch {
    aceito = false
  }

  let pdfUrl: string | null = null
  try {
    const settings = await pb.collection('app_settings').getList<Record<string, unknown>>(1, 1)
    const s = settings.items?.[0]
    const pdf = s ? String((s as Record<string, unknown>).columnist_term_pdf || '') : ''
    if (s && pdf) pdfUrl = fileUrl(s, 'columnist_term_pdf', pdf) || null
  } catch {
    pdfUrl = null
  }

  return { aceito, pdfUrl }
}

// Grava a data atual em columnist_terms_accepted_at do próprio usuário.
export async function aceitarTermo(): Promise<void> {
  const user = pb.authStore.record as unknown as Record<string, unknown> | undefined
  if (!user?.id) throw new Error('Usuário não autenticado')
  await pb.collection('users').update(String(user.id), {
    columnist_terms_accepted_at: new Date().toISOString(),
  })
}

// Cria o rascunho "Sem título" (author = usuário logado).
export async function criarRascunho(): Promise<ColumnArticle> {
  const user = pb.authStore.record as unknown as Record<string, unknown> | undefined
  if (!user?.id) throw new Error('Usuário não autenticado')
  return pb.collection('column_articles').create<Record<string, unknown>>(
    {
      title: 'Sem título',
      author: String(user.id),
      status: 'rascunho',
    },
    { expand: EXPAND_USER },
  ) as unknown as ColumnArticle
}

// Lista os artigos do autor (regra da 0193 já limita ao dono/admin).
export async function listarMeusArtigos(): Promise<ColumnArticle[]> {
  const user = pb.authStore.record as unknown as Record<string, unknown> | undefined
  if (!user?.id) throw new Error('Usuário não autenticado')
  const res = await pb.collection('column_articles').getList<Record<string, unknown>>(1, 100, {
    filter: `author = "${String(user.id)}"`,
    sort: '-created',
  })
  return (res.items || []) as unknown as ColumnArticle[]
}
