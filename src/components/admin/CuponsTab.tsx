// Painel "Cupons e Vouchers" (admin) — aba CUPONS.
// Lista da rota GET /backend/v1/admin/cupons (usos pagos, receita gerada e
// quem usou já vêm nela). Copiar link / mensagem via clipboard com fallback.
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
  alternarCupom,
  getCupons,
  formatarDesconto,
  formatarReceita,
  type CupomItem,
  type CupomUso,
} from '@/services/admin-cupons'
import { copiarTexto, dataCurta, linkCupom, msgCupom } from '@/lib/cupons-ui'
import { CupomFormDialog } from '@/components/admin/CuponsFormDialogs'

const APLICA_LABEL: Record<string, string> = {
  subscription: 'Assinaturas',
  magazine: 'Revistas',
  course: 'Cursos',
  mentorship: 'Mentorias',
}

function valePara(c: CupomItem): string {
  const list = (c.applies_to || []).map((a) => APLICA_LABEL[a] || a)
  return list.length > 0 ? list.join(', ') : '—'
}

function statusCupom(c: CupomItem): { label: string; cls: string } {
  if (!c.active) return { label: 'Inativo', cls: 'bg-slate-100 text-slate-700 border-slate-300' }
  if (Number(c.max_uses) > 0 && c.usos_pagos >= Number(c.max_uses)) {
    return { label: 'Esgotado', cls: 'bg-amber-100 text-amber-800 border-amber-300' }
  }
  if (c.expires_at && c.expires_at.slice(0, 10) < new Date().toISOString().slice(0, 10)) {
    return { label: 'Vencido', cls: 'bg-rose-100 text-rose-800 border-rose-300' }
  }
  return {
    label: 'Ativo',
    cls: 'bg-emerald-500 text-white border-transparent hover:bg-emerald-600',
  }
}

export default function CuponsTab() {
  const { toast } = useToast()
  const [items, setItems] = useState<CupomItem[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<CupomItem | null>(null)
  const [usosDe, setUsosDe] = useState<CupomItem | null>(null)
  const [togglingId, setTogglingId] = useState('')

  const carregar = useCallback(() => {
    setLoading(true)
    getCupons()
      .then((res) => setItems(res))
      .catch((err) => {
        console.error(err)
        toast({
          title: 'Erro ao carregar cupons',
          description: err instanceof Error ? err.message : 'Tente novamente.',
          variant: 'destructive',
        })
      })
      .finally(() => setLoading(false))
  }, [toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function alternar(c: CupomItem) {
    setTogglingId(c.id)
    try {
      await alternarCupom(c)
      toast({ title: c.active ? 'Cupom desativado' : 'Cupom ativado' })
      carregar()
    } catch (err) {
      toast({
        title: 'Erro ao alterar cupom',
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
            {loading ? 'Carregando…' : `${items.length} cupom(ns)`}
          </p>
          <Button
            onClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
          >
            <Plus className="mr-1 h-4 w-4" /> Novo cupom
          </Button>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Desconto</TableHead>
                <TableHead>Vale para</TableHead>
                <TableHead>Usos pagos</TableHead>
                <TableHead>Receita</TableHead>
                <TableHead>Validade</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                    Nenhum cupom criado ainda.
                  </TableCell>
                </TableRow>
              ) : (
                items.map((c) => {
                  const st = statusCupom(c)
                  const desconto = formatarDesconto(c.discount_type, c.discount_value)
                  const link = linkCupom(c.code)
                  const msg = msgCupom(c.code, desconto)
                  return (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono font-medium">{c.code}</TableCell>
                      <TableCell>{desconto}</TableCell>
                      <TableCell className="max-w-40 truncate">{valePara(c)}</TableCell>
                      <TableCell>
                        {c.usos_pagos}
                        {' / '}
                        {Number(c.max_uses) > 0 ? c.max_uses : '∞'}
                      </TableCell>
                      <TableCell>{formatarReceita(c.receita_gerada)}</TableCell>
                      <TableCell>{c.expires_at ? dataCurta(c.expires_at) : '—'}</TableCell>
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
                            aria-label={`Copiar link do cupom ${c.code}`}
                            title="Copiar link"
                          >
                            <Link2 className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copiar(msg, 'Mensagem copiada')}
                            aria-label={`Copiar mensagem WhatsApp do cupom ${c.code}`}
                            title="Copiar mensagem WhatsApp"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => copiar(c.code, 'Código copiado')}
                            aria-label={`Copiar código ${c.code}`}
                            title="Copiar código"
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setUsosDe(c)}
                            aria-label={`Ver quem usou o cupom ${c.code}`}
                            title="Ver quem usou"
                          >
                            <Users className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditing(c)
                              setDialogOpen(true)
                            }}
                            aria-label={`Editar cupom ${c.code}`}
                            title="Editar"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => alternar(c)}
                            disabled={togglingId === c.id}
                            aria-label={
                              c.active ? `Desativar cupom ${c.code}` : `Ativar cupom ${c.code}`
                            }
                            title={c.active ? 'Desativar' : 'Ativar'}
                          >
                            {togglingId === c.id ? (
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

      <CupomFormDialog
        open={dialogOpen}
        editing={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={carregar}
      />

      <Dialog open={!!usosDe} onOpenChange={(o) => !o && setUsosDe(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Usos pagos do cupom {usosDe?.code ? `— ${usosDe.code}` : ''}</DialogTitle>
            <DialogDescription>
              {usosDe ? `${usosDe.usos_pagos} uso(s) pago(s)` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-y-auto">
            {usosDe && usosDe.usos.length > 0 ? (
              <ul className="divide-y">
                {usosDe.usos.map((u: CupomUso, i) => (
                  <li key={i} className="py-2 text-sm">
                    <p className="font-medium">{u.nome || '—'}</p>
                    <p className="text-muted-foreground">{u.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Pagamento em {dataCurta(u.data)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Ninguém usou este cupom ainda.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
