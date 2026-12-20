// Painel "Cupons e Vouchers" (admin) — aba VOUCHERS.
// Lista da rota GET /backend/v1/admin/vouchers (usos + quem usou já vêm nela).
// Copiar link / mensagem WhatsApp via navigator.clipboard com fallback.
import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Copy, Link2, Loader2, MessageCircle, Pencil, Power, Plus, Users } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  getVouchers,
  alternarVoucher,
  type VoucherItem,
  type VoucherUso,
} from '@/services/admin-cupons'
import { copiarTexto, dataCurta, linkVoucher, msgVoucher } from '@/lib/cupons-ui'
import { VoucherFormDialog } from '@/components/admin/CuponsFormDialogs'

function planoNome(tier: string): string {
  return tier === 'ouro' ? 'Ouro' : 'Prata'
}

function statusVoucher(v: VoucherItem): { label: string; cls: string } {
  if (v.expired) return { label: 'Vencido', cls: 'bg-rose-100 text-rose-800 border-rose-300' }
  if (!v.active) return { label: 'Inativo', cls: 'bg-slate-100 text-slate-700 border-slate-300' }
  if (v.exhausted) return { label: 'Esgotado', cls: 'bg-amber-100 text-amber-800 border-amber-300' }
  return {
    label: 'Ativo',
    cls: 'bg-emerald-500 text-white border-transparent hover:bg-emerald-600',
  }
}

export default function VouchersTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<VoucherItem[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<VoucherItem | null>(null)
  const [usosDe, setUsosDe] = useState<VoucherItem | null>(null)
  const [togglingId, setTogglingId] = useState('')

  const carregar = useCallback(() => {
    setLoading(true)
    getVouchers()
      .then((res) => setItems(res))
      .catch((err) => {
        console.error(err)
        toast({
          title: 'Erro ao carregar vouchers',
          description: err instanceof Error ? err.message : 'Tente novamente.',
          variant: 'destructive',
        })
      })
      .finally(() => setLoading(false))
  }, [toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function alternar(v: VoucherItem) {
    setTogglingId(v.id)
    try {
      await alternarVoucher(v)
      toast({ title: v.active ? 'Voucher desativado' : 'Voucher ativado' })
      carregar()
    } catch (err) {
      toast({
        title: 'Erro ao alterar voucher',
        description: err instanceof Error ? err.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setTogglingId('')
    }
  }

  async function copiar(txt: string, oQue: string) {
    const ok = await copiarTexto(txt)
    toast({
      title: ok ? 'Copiado' : 'Não foi possível copiar',
      description: ok ? oQue : 'Copie manualmente.',
      variant: ok ? 'default' : 'destructive',
    })
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {loading ? 'Carregando…' : `${items.length} voucher(s)`}
          </p>
          <Button
            onClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
          >
            <Plus className="mr-1 h-4 w-4" /> Novo voucher
          </Button>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Plano</TableHead>
                <TableHead>Dias</TableHead>
                <TableHead>Usos</TableHead>
                <TableHead>Validade</TableHead>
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
                    Nenhum voucher criado ainda.
                  </TableCell>
                </TableRow>
              ) : (
                items.map((v) => {
                  const st = statusVoucher(v)
                  const link = linkVoucher(v.code)
                  const msg = msgVoucher(v.code, Number(v.days) || 0, v.plan_tier)
                  return (
                    <TableRow key={v.id}>
                      <TableCell className="font-mono font-medium">{v.code}</TableCell>
                      <TableCell>{planoNome(v.plan_tier)}</TableCell>
                      <TableCell>{v.days}</TableCell>
                      <TableCell>
                        {v.uses}
                        {' / '}
                        {Number(v.max_uses) > 0 ? v.max_uses : '∞'}
                      </TableCell>
                      <TableCell>{v.expires_at ? dataCurta(v.expires_at) : '—'}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={st.cls}>
                          {st.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copiar(link, 'Link copiado')}
                            aria-label={`Copiar link do voucher ${v.code}`}
                            title="Copiar link"
                          >
                            <Link2 className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copiar(msg, 'Mensagem copiada')}
                            aria-label={`Copiar mensagem WhatsApp do voucher ${v.code}`}
                            title="Copiar mensagem WhatsApp"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copiar(v.code, 'Código copiado')}
                            aria-label={`Copiar código ${v.code}`}
                            title="Copiar código"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setUsosDe(v)}
                            aria-label={`Ver quem usou o voucher ${v.code}`}
                            title="Ver quem usou"
                          >
                            <Users className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditing(v)
                              setDialogOpen(true)
                            }}
                            aria-label={`Editar voucher ${v.code}`}
                            title="Editar"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => alternar(v)}
                            disabled={togglingId === v.id}
                            aria-label={
                              v.active ? `Desativar voucher ${v.code}` : `Ativar voucher ${v.code}`
                            }
                            title={v.active ? 'Desativar' : 'Ativar'}
                          >
                            {togglingId === v.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Power className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <VoucherFormDialog
        open={dialogOpen}
        editing={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={carregar}
      />

      <Dialog open={!!usosDe} onOpenChange={(o) => !o && setUsosDe(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Usos do voucher {usosDe?.code ? `— ${usosDe.code}` : ''}</DialogTitle>
            <DialogDescription>
              {usosDe ? `${usosDe.uses} uso(s) registrado(s)` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto">
            {usosDe && usosDe.used_by.length > 0 ? (
              <ul className="divide-y">
                {usosDe.used_by.map((u: VoucherUso, i) => (
                  <li key={i} className="py-2 text-sm">
                    <p className="font-medium">{u.name || '—'}</p>
                    <p className="text-muted-foreground">{u.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Resgatado em {dataCurta(u.redeemed_at)}
                      {u.granted_until ? ` · acesso até ${dataCurta(u.granted_until)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Ninguém usou este voucher ainda.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
