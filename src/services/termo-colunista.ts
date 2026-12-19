import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// ADMIN > Configurações > Termo do Colunista (passo 2 do colunista).
// Lê e grava o PDF do termo em app_settings.columnist_term_pdf (migração 0194).
// ---------------------------------------------------------------------------

export type EstadoTermoAdmin = {
  pdfUrl: string | null
}

export async function getTermoColunista(): Promise<EstadoTermoAdmin> {
  const res = await pb.collection('app_settings').getList<Record<string, unknown>>(1, 1)
  const s = res.items?.[0]
  if (!s) return { pdfUrl: null }
  const pdf = String((s as Record<string, unknown>).columnist_term_pdf || '')
  if (!pdf) return { pdfUrl: null }
  const url = pb.files.getUrl(s as never, pdf, {})
  return { pdfUrl: url || null }
}

// Substitui o PDF atual (remove o antigo para não acumular lixo no storage).
export async function salvarTermoColunista(arquivo: File): Promise<EstadoTermoAdmin> {
  const res = await pb.collection('app_settings').getList<Record<string, unknown>>(1, 1)
  const atual = res.items?.[0]
  if (!atual) throw new Error('Registro de configurações não encontrado')
  const pdfAntigo = String((atual as Record<string, unknown>).columnist_term_pdf || '')
  const salvo = await pb
    .collection('app_settings')
    .update<Record<string, unknown>>(String(atual.id), { columnist_term_pdf: arquivo })
  const pdfNovo = String((salvo as Record<string, unknown>).columnist_term_pdf || '')
  return { pdfUrl: pdfNovo ? pb.files.getUrl(salvo as never, pdfNovo, {}) : null }
}
