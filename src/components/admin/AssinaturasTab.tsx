// Painel de Vendas (admin) — PARTE B: aba "Assinaturas".
//
// Tabela server-side paginada (50/página, mesma rota do hook admin_vendas.js:
// GET /backend/v1/admin/vendas/assinaturas) com nome, e-mail, plano, forma de
// pagamento, início, "Acesso até", dias restantes e status com badge
// (Ativa / Vence em 30 dias / Vencida), filtro por status e busca — passados
// como query à rota. Exportação CSV vai pela rota server-side de export
// (admin_export.js) — o navegador nunca monta o arquivo.
import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Card, CardContent } from '@/components/ui/card'
import { Download, Loader2, Search } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  getAssinaturas,
  type AssinaturaItem,
  type AssinaturasStatusFiltro,
} from '@/services/admin-assinaturas'
import { exportAdminCsv } from '@/lib/admin-export'

const PAGE_SIZE = 50

const STATUS_OPTS: { value: AssinaturasStatusFiltro; label: string }[] = [
  { value: '', label: 'Todos os status' },
  { value: 'ativa', label: 'Ativa' },
  { value: 'vence_30', label: 'Vence em 30 dias' },
  { value: 'vencida', label: 'Vencida' },
]

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  ativa: {
    label: 'Ativa',
    cls: 'bg-emerald-500 text-white border-transparent hover:bg-emerald-600',
  },
  vence_30: { label: 'Vence em 30 dias', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  vencida: { label: 'Vencida', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
}

// Sentinela do filtro "todos" (Radix Select não aceita value="").
const TODOS = 'all'

function formatarDataCivil(data: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) return '—'
  const [y, m, d] = data.split('-')
  return `${d}/${m}/${y}`
}

export default function AssinaturasTab() {
  const { toast } = useToast()

  const [statusFiltro, setStatusFiltro] = useState<AssinaturasStatusFiltro | typeof TODOS>(TODOS)
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')

  const [items, setItems] = useState<AssinaturaItem[]>([])
  const [page, setPage] = useState(1)
  const [totalItems, setTotalItems] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)

  const statusQuery = statusFiltro === TODOS ? '' : statusFiltro

  const carregar = useCallback(
    (p: number, status: AssinaturasStatusFiltro, search: string) => {
      setLoading(true)
      getAssinaturas({ page: p, perPage: PAGE_SIZE, status, search })
        .then((res) => {
          setItems(res.items || [])
          setTotalItems(res.totalItems || 0)
          setTotalPages(Math.max(1, res.totalPages || 1))
        })
        .catch((err) => {
          console.error(err)
          toast({
            title: 'Erro ao carregar assinaturas',
            description: err instanceof Error ? err.message : 'Tente novamente.',
            variant: 'destructive',
          })
        })
        .finally(() => setLoading(false))
    },
    [toast],
  )

  useEffect(() => {
    carregar(page, statusQuery, buscaAplicada)
  }, [page, statusQuery, buscaAplicada, carregar])

  // Mudança de filtro volta para a página 1
  useEffect(() => {
    setPage(1)
  }, [statusQuery, buscaAplicada])

  const aplicarBusca = () => setBuscaAplicada(busca.trim())

  const handleExport = async () => {
    setExporting(true)
    try {
      // CSV da BASE INTEIRA gerado no servidor (admin_export.js), com os
      // mesmos filtros status/search da aba.
      await exportAdminCsv('assinaturas', {
        status: statusQuery || undefined,
        search: buscaAplicada || undefined,
      })
      toast({ title: 'Exportação concluída', description: 'CSV de assinaturas baixado.' })
    } catch (err: unknown) {
      toast({
        title: 'Erro ao exportar assinaturas',
        description: err instanceof Error ? err.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Filtros + exportação */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label htmlFor="assin-status" className="text-xs font-medium text-slate-500">
              Status
            </label>
            <Select
              value={statusFiltro}
              onValueChange={(v) => setStatusFiltro(v as AssinaturasStatusFiltro | typeof TODOS)}
            >
              <SelectTrigger id="assin-status" className="w-[180px]">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTS.map((o) => (
                  <SelectItem key={o.value || TODOS} value={o.value || TODOS}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 flex-1 min-w-[220px]">
            <label htmlFor="assin-busca" className="text-xs font-medium text-slate-500">
              Buscar assinante
            </label>
            <div className="flex gap-2">
              <Input
                id="assin-busca"
                placeholder="Nome ou e-mail"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && aplicarBusca()}
              />
              <Button variant="outline" onClick={aplicarBusca} aria-label="Buscar assinante">
                <Search className="w-4 h-4" />
              </Button>
            </div>
          </div>
          <Button onClick={handleExport} disabled={exporting} variant="outline">
            {exporting ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            Exportar CSV
          </Button>
        </CardContent>
      </Card>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Assinantes com plano, forma de pagamento e validade
              </caption>
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-left">
                  <th className="p-3 font-semibold" scope="col">
                    Nome
                  </th>
                  <th className="p-3 font-semibold" scope="col">
                    E-mail
                  </th>
                  <th className="p-3 font-semibold" scope="col">
                    Plano
                  </th>
                  <th className="p-3 font-semibold" scope="col">
                    Forma de pagamento
                  </th>
                  <th className="p-3 font-semibold" scope="col">
                    Início
                  </th>
                  <th className="p-3 font-semibold" scope="col">
                    Acesso até
                  </th>
                  <th className="p-3 font-semibold" scope="col">
                    Dias restantes
                  </th>
                  <th className="p-3 font-semibold" scope="col">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((a) => {
                  const st = STATUS_BADGE[a.status] || { label: a.status, cls: '' }
                  return (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="p-3 font-medium text-slate-800">{a.nome || '—'}</td>
                      <td className="p-3 text-slate-500 max-w-[220px] truncate">
                        {a.email || '—'}
                      </td>
                      <td className="p-3 whitespace-nowrap">{a.plano}</td>
                      <td className="p-3 whitespace-nowrap">{a.forma || '—'}</td>
                      <td className="p-3 whitespace-nowrap text-slate-500">
                        {formatarDataCivil(a.inicio)}
                      </td>
                      <td className="p-3 whitespace-nowrap">{formatarDataCivil(a.acesso_ate)}</td>
                      <td className="p-3 whitespace-nowrap text-slate-500">
                        {a.dias_restantes === null ? '—' : a.dias_restantes}
                      </td>
                      <td className="p-3">
                        <Badge className={st.cls}>{st.label}</Badge>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {items.length === 0 && (
              <div className="p-8 text-center text-slate-500" aria-live="polite">
                {loading ? 'Carregando...' : 'Nenhum assinante encontrado com os filtros atuais.'}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Paginação: 50 por página, contagem do totalItems do servidor */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="text-sm text-slate-500" aria-live="polite">
          Página {page} de {totalPages} — {totalItems} assinantes
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Próxima
          </Button>
        </div>
      </div>
    </div>
  )
}
