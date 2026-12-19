// Fluxo "Submeter artigo" pelo Hub (frontend): constantes compartilhadas,
// tipos locais e chamadas ao PocketBase (collections articles e authors).
// O backend (regras de acesso e campos) já está pronto — nada aqui inventa
// campos: submitted_by/theme/theme_other/summary/photo_captions/
// accepted_terms_at existem na collection "articles"; user/role_title/city/
// social existem em "authors".
import pb from '@/lib/pocketbase/client'

/** Os 10 temas exatos do select "theme" da collection articles. */
export const TEMAS_ARTIGO = [
  'NRs e legislação',
  'Gestão de SST',
  'HOP e Fatores Humanos',
  'Cultura de segurança',
  'Ergonomia',
  'Saúde ocupacional',
  'Riscos psicossociais',
  'Higiene ocupacional',
  'Educação e treinamento em SST',
  'Outro',
] as const

export type TemaArtigo = (typeof TEMAS_ARTIGO)[number]

/** Status traduzido na área do aluno (admin continua com os rótulos crus). */
export const STATUS_ARTIGO_LABEL: Record<string, string> = {
  submitted: 'Enviado',
  approved: 'Aprovado',
  rejected: 'Não selecionado',
  draft: 'Rascunho',
  em_revisao: 'Em revisão',
  ajustes: 'Ajustes solicitados',
  publicado: 'Publicado',
}

export const MAX_RESUMO = 500
export const MAX_MINICURRICULO = 400
export const MAX_ARQUIVO_MB = 10
export const MAX_IMAGENS = 5

export interface MeuArtigo {
  id: string
  title: string
  theme?: string
  theme_other?: string
  status?: string
  summary?: string
  editorial_comments?: string
  created?: string
}

/** Artigos enviados pelo usuário logado (submitted_by = usuário). */
export async function listarMeusArtigos(userId: string): Promise<MeuArtigo[]> {
  const recs = await pb.collection('articles').getFullList({
    filter: `submitted_by="${userId}"`,
    sort: '-created',
  })
  return recs.map((r) => ({
    id: r.id,
    title: (r as any).title ?? '',
    theme: (r as any).theme,
    theme_other: (r as any).theme_other,
    status: (r as any).status,
    summary: (r as any).summary,
    editorial_comments: (r as any).editorial_comments,
    created: (r as any).created,
  }))
}

/** Author do usuário logado (collection authors, campo user = relação). */
export async function buscarMeuAuthor(userId: string) {
  const recs = await pb.collection('authors').getList(1, 1, {
    filter: `user="${userId}"`,
  })
  return recs.items[0] ?? null
}

/**
 * Cadastro antigo (user vazio) com o MESMO e-mail do usuário logado: pede ao
 * servidor (pb_hook author_vinculo_email.js) para VINCULAR esse registro
 * preenchendo user — atualização server-side, porque a regra update da
 * collection authors não cobre registros sem user. Retorna o id vinculado ou
 * null quando não há o que vincular (já vinculado ou nenhum com esse e-mail).
 * Falha aqui NUNCA bloqueia o envio do artigo.
 */
export async function vincularAuthorPorEmail(userId: string): Promise<string | null> {
  try {
    const res = await pb.send('/backend/v1/authors/vincular-email', {
      method: 'POST',
      body: { user_id: userId },
    })
    const data = (res ?? {}) as { linked?: boolean; author_id?: string }
    return data.linked && data.author_id ? data.author_id : null
  } catch {
    return null
  }
}

export interface FotoLegenda {
  legenda: string
  credito: string
}

export interface EnvioArtigoPayload {
  // autor
  whatsapp: string
  cidade: string
  roleTitle: string
  minicurriculo: string
  social: string
  fotoAutor: File | null
  // artigo
  titulo: string
  tema: TemaArtigo
  temaOutro: string
  resumo: string
  arquivo: File
  imagens: File[]
  legendas: FotoLegenda[]
}

/**
 * Cria (ou reutiliza) o author do usuário e cria o article com status
 * "submitted", submitted_by = usuário e accepted_terms_at = agora.
 */
export async function enviarArtigo(userId: string, payload: EnvioArtigoPayload) {
  let authorId: string | null = null
  const existente = await buscarMeuAuthor(userId).catch(() => null)
  if (existente) authorId = existente.id

  if (!authorId) {
    // Nenhum author com user = usuário. Pode existir CADASTRO ANTIGO (do
    // /submeter-artigo público) com o mesmo e-mail e user vazio — o servidor
    // vincula esse registro em vez de criar duplicado (hook
    // author_vinculo_email.js, atualização server-side via saveNoValidate).
    const vinculado = await vincularAuthorPorEmail(userId)
    if (vinculado) authorId = vinculado
  }

  if (authorId) {
    // Atualiza o author existente (nome/e-mail vêm do cadastro — o form é
    // só-leitura e não os reenvia). Desde a 0200 a regra update permite o
    // próprio usuário (user = @request.auth.id); se ainda assim falhar, o
    // envio SEGUE com o author existente (falha nunca bloqueia o artigo).
    const form = new FormData()
    form.append('phone', payload.whatsapp || '')
    form.append('city', payload.cidade || '')
    form.append('role_title', payload.roleTitle || '')
    form.append('bio', payload.minicurriculo || '')
    form.append('social', payload.social || '')
    if (payload.fotoAutor) form.append('photos', payload.fotoAutor)
    await pb
      .collection('authors')
      .update(authorId, form)
      .catch(() => {})
  } else {
    const form = new FormData()
    form.append('name', (pb.authStore.record as any)?.name || '')
    form.append('email', (pb.authStore.record as any)?.email || '')
    form.append('phone', payload.whatsapp || '')
    form.append('city', payload.cidade || '')
    form.append('role_title', payload.roleTitle || '')
    form.append('bio', payload.minicurriculo || '')
    form.append('social', payload.social || '')
    form.append('user', userId)
    if (payload.fotoAutor) form.append('photos', payload.fotoAutor)
    const created = await pb.collection('authors').create(form)
    authorId = created.id
  }

  const form = new FormData()
  form.append('title', payload.titulo)
  form.append('author', authorId)
  form.append('submitted_by', userId)
  form.append('status', 'submitted')
  form.append('theme', payload.tema)
  if (payload.tema === 'Outro') form.append('theme_other', payload.temaOutro || '')
  form.append('summary', payload.resumo || '')
  if (payload.arquivo.type === 'application/pdf') {
    form.append('article_pdf_file', payload.arquivo)
  } else {
    form.append('article_word_file', payload.arquivo)
  }
  for (const img of payload.imagens) form.append('article_photos', img)
  form.append('photo_captions', JSON.stringify(payload.legendas))
  form.append('accepted_terms_at', new Date().toISOString())

  return pb.collection('articles').create(form)
}

/** Valida o arquivo do artigo (Word/PDF, 10 MB). Retorna erro em pt-BR ou null. */
export function validarArquivoArtigo(file: File): string | null {
  const nome = (file.name || '').toLowerCase()
  const ehPdf = file.type === 'application/pdf' || nome.endsWith('.pdf')
  const ehWord =
    file.type === 'application/msword' ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    nome.endsWith('.doc') ||
    nome.endsWith('.docx')
  if (!ehPdf && !ehWord) {
    return 'Formato inválido. Envie o artigo em Word (.docx) ou PDF.'
  }
  if (file.size / (1024 * 1024) > MAX_ARQUIVO_MB) {
    return `Arquivo muito grande. O tamanho máximo é ${MAX_ARQUIVO_MB}MB.`
  }
  return null
}

/** Valida uma imagem (JPG/PNG, 10 MB). Retorna erro em pt-BR ou null. */
export function validarImagem(file: File): string | null {
  const nome = (file.name || '').toLowerCase()
  const ehJpgPng =
    file.type === 'image/jpeg' ||
    file.type === 'image/png' ||
    nome.endsWith('.jpg') ||
    nome.endsWith('.jpeg') ||
    nome.endsWith('.png')
  if (!ehJpgPng) {
    return 'Formato inválido. Use imagens JPG ou PNG.'
  }
  if (file.size / (1024 * 1024) > MAX_ARQUIVO_MB) {
    return `Imagem muito grande. O tamanho máximo é ${MAX_ARQUIVO_MB}MB.`
  }
  return null
}
