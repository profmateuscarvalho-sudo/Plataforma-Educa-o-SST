// Painel de Vendas (admin) — assinaturas (Parte B).
//
// Cliente da rota server-side GET /backend/v1/admin/vendas/assinaturas
// (pocketbase/hooks/admin_vendas.js): assinantes Prata/Ouro com plano, forma
// de pagamento, início, "Acesso até", dias restantes e status calculado.
// Paginado NO SERVIDOR (50/página, totalItems do response) — o cliente nunca
// baixa a lista inteira.
import pb from '@/lib/pocketbase/client'

export type AssinaturasStatusFiltro = '' | 'ativa' | 'vence_30' | 'vencida'

export interface AssinaturaItem {
  id: string
  nome: string
  email: string
  plano: string
  forma: string
  inicio: string
  acesso_ate: string
  dias_restantes: number | null
  status: 'ativa' | 'vence_30' | 'vencida'
}

export interface AssinaturasListResponse {
  page: number
  per_page: number
  totalItems: number
  totalPages: number
  items: AssinaturaItem[]
}

export interface AssinaturasFiltros {
  status?: AssinaturasStatusFiltro
  search?: string
  page?: number
  perPage?: number
}

function qs(filtros: AssinaturasFiltros): string {
  const p = new URLSearchParams()
  if (filtros.status) p.set('status', filtros.status)
  if (filtros.search) p.set('search', filtros.search)
  p.set('page', String(filtros.page || 1))
  p.set('per_page', String(filtros.perPage || 50))
  return p.toString()
}

/** Listagem paginada de assinantes (50/página no servidor). */
export async function getAssinaturas(
  filtros: AssinaturasFiltros = {},
): Promise<AssinaturasListResponse> {
  return pb.send<AssinaturasListResponse>(`/backend/v1/admin/vendas/assinaturas?${qs(filtros)}`, {
    method: 'GET',
  })
}

// ---------------------------------------------------------------------------
// Compras do aluno — cliente de GET /backend/v1/admin/students/{id}/compras
// (pocketbase/hooks/admin_students.js): histórico de pagamentos do aluno
// com produto, valor, forma de pagamento, status e data.
// ---------------------------------------------------------------------------
export interface AlunoCompraItem {
  id: string
  created: string
  produto_tipo: string
  produto_nome: string
  amount: number
  forma: string
  status: string
}

export async function getAlunoCompras(alunoId: string): Promise<AlunoCompraItem[]> {
  const res = await pb.send<{ items: AlunoCompraItem[] }>(
    `/backend/v1/admin/students/${encodeURIComponent(alunoId)}/compras`,
    { method: 'GET' },
  )
  return res.items || []
}
