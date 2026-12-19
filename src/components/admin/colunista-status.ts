// Selo de status dos artigos do colunista — mesmo padrão da MinhaColuna.
// (Compartilhado entre a aba Artigos do admin e a tela de leitura.)

export const STATUS_LABEL: Record<string, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  em_revisao: 'Em revisão',
  aprovado: 'Aprovado',
  publicado: 'Publicado',
  devolvido: 'Devolvido',
}

export const STATUS_CLASSE: Record<string, string> = {
  rascunho: 'bg-slate-200 text-slate-700',
  enviado: 'bg-blue-100 text-blue-700',
  em_revisao: 'bg-amber-100 text-amber-700',
  aprovado: 'bg-green-100 text-green-700',
  publicado: 'bg-green-800 text-white',
  devolvido: 'bg-red-100 text-red-700',
}

export function statusLabel(status: string): string {
  return STATUS_LABEL[status] || status
}

export function statusClasse(status: string): string {
  return STATUS_CLASSE[status] || 'bg-slate-200 text-slate-700'
}

export function dataCurta(iso: string | null | undefined): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return ''
  }
}
