// Exportações CSV do admin — geradas NO SERVIDOR (pocketbase/hooks/admin_export.js,
// rota GET /backend/v1/admin/export/{tipo}) com BOM \uFEFF e separador ";",
// percorrendo todas as páginas em lotes de 500. O navegador só recebe o
// arquivo pronto: nunca monta a listagem inteira no cliente.
import pb from '@/lib/pocketbase/client'

export type AdminExportTipo = 'leads' | 'students' | 'payments' | 'assinaturas'

/** Filtros opcionais por tipo — passados como query à rota de export. */
export interface AdminExportFiltros {
  /** students / payments / assinaturas: busca por nome ou e-mail. */
  search?: string
  /** students / payments / assinaturas: filtro de status. */
  status?: string
  /** payments (vendas): janela de datas AAAA-MM-DD. */
  from?: string
  to?: string
}

function qs(filtros?: AdminExportFiltros): string {
  const p = new URLSearchParams()
  if (filtros?.search) p.set('search', filtros.search)
  if (filtros?.status) p.set('status', filtros.status)
  if (filtros?.from) p.set('from', filtros.from)
  if (filtros?.to) p.set('to', filtros.to)
  const s = p.toString()
  return s ? `?${s}` : ''
}

/**
 * Baixa o CSV server-side do tipo informado. A rota responde o arquivo pronto
 * (text/csv); lê-lo como blob preserva o BOM e o separador ";".
 */
export async function exportAdminCsv(tipo: AdminExportTipo, filtros?: AdminExportFiltros) {
  const res = await pb.send<Blob>(`/backend/v1/admin/export/${tipo}${qs(filtros)}`, {
    method: 'GET',
    headers: { Accept: 'text/csv' },
    responseType: 'blob',
  })

  const blob = res instanceof Blob ? res : new Blob([res], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${tipo}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
