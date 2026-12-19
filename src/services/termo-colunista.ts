import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// ADMIN > Configurações > Termo do Colunista (passo 2 do colunista).
// Lê e grava o PDF do termo na coleção columnist_term (campo term_pdf,
// registro único — migração 0194; app_settings é chave/valor só-texto).
// ---------------------------------------------------------------------------

export type EstadoTermoAdmin = {
  pdfUrl: string | null
}

export async function getTermoColunista(): Promise<EstadoTermoAdmin> {
  const res = await pb.collection('columnist_term').getList<Record<string, unknown>>(1, 1)
  const s = res.items?.[0]
  if (!s) return { pdfUrl: null }
  const pdf = String((s as Record<string, unknown>).term_pdf || '')
  if (!pdf) return { pdfUrl: null }
  const url = pb.files.getUrl(s as never, pdf, {})
  return { pdfUrl: url || null }
}

// Substitui o PDF atual (remove o antigo para não acumular lixo no storage).
export async function salvarTermoColunista(arquivo: File): Promise<EstadoTermoAdmin> {
  const res = await pb.collection('columnist_term').getList<Record<string, unknown>>(1, 1)
  const atual = res.items?.[0]
  if (!atual) {
    // Registro único ainda não existe — o admin cria o primeiro.
    const salvo = await pb
      .collection('columnist_term')
      .create<Record<string, unknown>>({ term_pdf: arquivo })
    const pdfNovo = String((salvo as Record<string, unknown>).term_pdf || '')
    return { pdfUrl: pdfNovo ? pb.files.getUrl(salvo as never, pdfNovo, {}) : null }
  }
  const salvo = await pb
    .collection('columnist_term')
    .update<Record<string, unknown>>(String(atual.id), { term_pdf: arquivo })
  const pdfNovo = String((salvo as Record<string, unknown>).term_pdf || '')
  return { pdfUrl: pdfNovo ? pb.files.getUrl(salvo as never, pdfNovo, {}) : null }
}
