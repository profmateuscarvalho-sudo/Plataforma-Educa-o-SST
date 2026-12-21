// Painel "Empresas parceiras" (admin) — lista.
// Dados da rota server-side GET /backend/v1/admin/empresas
// (pocketbase/hooks/partner_empresas_rota.js), que já traz vagas
// usadas/total e os funcionários vinculados por empresa.
import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Building2, Loader2, Pencil, Plus } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { getEmpresas, type EmpresaItem } from '@/services/admin-empresas'
import { EmpresaFormDialog } from '@/components/admin/EmpresaFormDialog'
import { EmpresaDetalheSheet } from '@/components/admin/EmpresaDetalheSheet'
import { dataCurta } from '@/lib/cupons-ui'

function statusEmpresa(c: EmpresaItem): { label: string; cls: string } {
  if (!c.active) return { label: 'Inativa', cls: 'bg-slate-100 text-slate-700 border-slate-300' }
  return {
    label: 'Ativa',
    cls: 'bg-emerald-500 text-white border-transparent hover:bg-emerald-600',
  }
}

function barraVagas(c: EmpresaItem) {
  const total = Number(c.seats) || 0
  const usados = Number(c.seats_used) || 0
  const pct = total > 0 ? Math.min(100, Math.round((usados / total) * 100)) : 0
  const cor = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-400' : 'bg-primary'
  return { total, usados, pct, cor }
}

export default function EmpresasTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<EmpresaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<EmpresaItem | null>(null)
  const [detalhe, setDetalhe] = useState<EmpresaItem | null>(null)
  const [detalheOpen, setDetalheOpen] = useState(false)

  const carregar = useCallback(() => {
    setLoading(true)
    getEmpresas()
      .then((res) => setItems(res))
      .catch((err) => {
        console.error(err)
        toast({
          title: 'Erro ao carregar empresas',
          description: err instanceof Error ? err.message : 'Tente novamente.',
          variant: 'destructive',
        })
      })
      .finally(() => setLoading(false))
  }, [toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {loading ? 'Carregando…' : `${items.length} empresa(s)`}
          </p>
          <Button
            onClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
          >
            <Plus className="mr-1 h-4 w-4" /> Nova empresa
          </Button>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead>Domínios</TableHead>
                <TableHead>Plano</TableHead>
                <TableHead>Contrato até</TableHead>
                <TableHead>Vagas</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    <Building2 className="mx-auto mb-2 h-6 w-6 text-muted-foreground/60" />
                    Nenhuma empresa cadastrada ainda.
                  </TableCell>
                </TableRow>
              ) : (
                items.map((c) => {
                  const st = statusEmpresa(c)
                  const v = barraVagas(c)
                  const dominios = (c.domains || '')
                    .split(',')
                    .map((d) => d.trim())
                    .filter(Boolean)
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium">
                        <button
                          type="button"
                          onClick={() => {
                            setDetalhe(c)
                            setDetalheOpen(true)
                          }}
                          className="rounded text-left font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`Ver detalhes da empresa ${c.name}`}
                        >
                          {c.name}
                        </button>
                      </TableCell>
                      <TableCell className="max-w-48">
                        {dominios.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {dominios.map((d) => (
                              <Badge
                                key={d}
                                variant="outline"
                                className="font-mono text-xs font-normal"
                              >
                                @{d}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            c.plan_tier === 'ouro'
                              ? 'bg-amber-100 text-amber-800 border-amber-300'
                              : 'bg-slate-100 text-slate-700 border-slate-300'
                          }
                        >
                          {c.plan_tier === 'ouro' ? 'Ouro' : 'Prata'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {c.contract_end_date ? dataCurta(c.contract_end_date) : '—'}
                      </TableCell>
                      <TableCell>
                        {v.total > 0 ? (
                          <div className="flex min-w-32 items-center gap-2">
                            <span className="whitespace-nowrap text-sm tabular-nums">
                              {v.usados}/{v.total}
                            </span>
                            <div
                              className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
                              role="progressbar"
                              aria-valuenow={v.usados}
                              aria-valuemin={0}
                              aria-valuemax={v.total}
                              aria-label={`Vagas usadas de ${c.name}: ${v.usados} de ${v.total}`}
                            >
                              <div
                                className={`h-full rounded-full transition-all ${v.cor}`}
                                style={{ width: `${v.pct}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-sm">
                            {v.usados} <span className="text-muted-foreground">/ ilimitado</span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={st.cls}>
                          {st.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditing(c)
                            setDialogOpen(true)
                          }}
                          aria-label={`Editar empresa ${c.name}`}
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <EmpresaFormDialog
        open={dialogOpen}
        editing={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={carregar}
      />

      <EmpresaDetalheSheet
        open={detalheOpen}
        empresa={detalhe}
        onClose={() => setDetalheOpen(false)}
      />
    </Card>
  )
}
