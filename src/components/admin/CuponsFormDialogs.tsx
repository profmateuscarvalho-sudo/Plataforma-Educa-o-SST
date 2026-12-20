// Painel Cupons e Vouchers (admin) — formulários de criação/edição.
// Gravação direta nas coleções (vouchers/coupons, regras só-admin); a
// validação (código MAIÚSCULO, unicidade) vive nos hooks do backend.
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Loader2, Wand2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  criarCupom,
  criarVoucher,
  gerarCodigoVoucher,
  salvarCupom,
  salvarVoucher,
  type CupomAplica,
  type CupomFormValues,
  type CupomItem,
  type PlanTier,
  type VoucherFormValues,
  type VoucherItem,
} from '@/services/admin-cupons'
import { getErrorMessage } from '@/lib/form-errors'

const VAZIO_VOUCHER: VoucherFormValues = {
  code: '',
  plan_tier: 'prata',
  days: 30,
  max_uses: 0,
  expires_at: '',
  note: '',
  active: true,
}

const VAZIO_CUPOM: CupomFormValues = {
  code: '',
  discount_type: 'percent',
  discount_value: 10,
  applies_to: ['subscription'],
  max_uses: 0,
  expires_at: '',
  note: '',
  active: true,
}

const APLICA_OPS: { value: CupomAplica; label: string }[] = [
  { value: 'subscription', label: 'Assinaturas' },
  { value: 'magazine', label: 'Revistas' },
  { value: 'course', label: 'Cursos' },
  { value: 'mentorship', label: 'Mentorias' },
]

const DIAS_RAPIDOS = [30, 90, 180, 365]

interface PropsComuns {
  open: boolean
  onClose: () => void
  /** recarrega a lista depois de salvar */
  onSaved: () => void
}

interface VoucherDialogProps extends PropsComuns {
  editing: VoucherItem | null
}

export function VoucherFormDialog({ open, onClose, onSaved, editing }: VoucherDialogProps) {
  const { toast } = useToast()
  const [form, setForm] = useState<VoucherFormValues>(VAZIO_VOUCHER)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!open) return
    setErro('')
    if (editing) {
      setForm({
        code: editing.code || '',
        plan_tier: (editing.plan_tier === 'ouro' ? 'ouro' : 'prata') as PlanTier,
        days: Number(editing.days) || 0,
        max_uses: Number(editing.max_uses) || 0,
        expires_at: (editing.expires_at || '').slice(0, 10),
        note: editing.note || '',
        active: editing.active !== false,
      })
    } else {
      setForm(VAZIO_VOUCHER)
    }
  }, [open, editing])

  const set = <K extends keyof VoucherFormValues>(k: K, v: VoucherFormValues[K]) =>
    setForm((f) => ({ ...f, [k]: v }))

  async function salvar() {
    setErro('')
    if (!form.code.trim()) {
      setErro('Informe o código do voucher.')
      return
    }
    if (!Number.isFinite(form.days) || form.days <= 0) {
      setErro('Informe a quantidade de dias (maior que zero).')
      return
    }
    if (!Number.isFinite(form.max_uses) || form.max_uses < 0) {
      setErro('Limite de usos inválido (0 = ilimitado).')
      return
    }
    setSaving(true)
    try {
      if (editing) {
        await salvarVoucher(editing.id, form)
        toast({ title: 'Voucher atualizado' })
      } else {
        await criarVoucher(form)
        toast({ title: 'Voucher criado' })
      }
      onSaved()
      onClose()
    } catch (err) {
      setErro(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar voucher' : 'Novo voucher'}</DialogTitle>
          <DialogDescription>
            O voucher concede {form.days || 0} dias de acesso ao plano selecionado.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="voucher-code">Código</Label>
            <div className="flex gap-2">
              <Input
                id="voucher-code"
                value={form.code}
                onChange={(e) => set('code', e.target.value.toUpperCase())}
                placeholder="PRATA-7K2Q"
                autoComplete="off"
                className="font-mono uppercase"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => set('code', gerarCodigoVoucher(form.plan_tier))}
                aria-label="Gerar código aleatório"
              >
                <Wand2 className="mr-1 h-4 w-4" /> Gerar
              </Button>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="voucher-plano">Plano</Label>
            <Select value={form.plan_tier} onValueChange={(v) => set('plan_tier', v as PlanTier)}>
              <SelectTrigger id="voucher-plano">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="prata">Prata</SelectItem>
                <SelectItem value="ouro">Ouro</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="voucher-dias">Dias de acesso</Label>
            <Input
              id="voucher-dias"
              type="number"
              min={1}
              inputMode="numeric"
              value={form.days}
              onChange={(e) => set('days', Number(e.target.value))}
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {DIAS_RAPIDOS.map((d) => (
                <Button
                  key={d}
                  type="button"
                  size="sm"
                  variant={form.days === d ? 'default' : 'outline'}
                  onClick={() => set('days', d)}
                >
                  {d} dias
                </Button>
              ))}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="voucher-maxuses">Limite de usos</Label>
            <Input
              id="voucher-maxuses"
              type="number"
              min={0}
              inputMode="numeric"
              value={form.max_uses}
              onChange={(e) => set('max_uses', Number(e.target.value))}
            />
            <p className="text-xs text-muted-foreground">0 = ilimitado</p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="voucher-validade">Validade (opcional)</Label>
            <Input
              id="voucher-validade"
              type="date"
              value={form.expires_at}
              onChange={(e) => set('expires_at', e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Gravada sem deslocamento de fuso (AAAA-MM-DD).
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="voucher-note">Observação</Label>
            <Input
              id="voucher-note"
              value={form.note}
              onChange={(e) => set('note', e.target.value)}
              placeholder="Ex.: brinde para alunos do evento"
              autoComplete="off"
            />
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="voucher-ativo"
              checked={form.active}
              onCheckedChange={(c) => set('active', c)}
            />
            <Label htmlFor="voucher-ativo">Ativo</Label>
          </div>

          {erro && <p className="text-sm text-destructive">{erro}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={saving}>
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface CupomDialogProps extends PropsComuns {
  editing: CupomItem | null
}

export function CupomFormDialog({ open, onClose, onSaved, editing }: CupomDialogProps) {
  const { toast } = useToast()
  const [form, setForm] = useState<CupomFormValues>(VAZIO_CUPOM)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!open) return
    setErro('')
    if (editing) {
      setForm({
        code: editing.code || '',
        discount_type: editing.discount_type === 'fixed' ? 'fixed' : 'percent',
        discount_value: Number(editing.discount_value) || 0,
        applies_to: (editing.applies_to || []) as CupomAplica[],
        max_uses: Number(editing.max_uses) || 0,
        expires_at: (editing.expires_at || '').slice(0, 10),
        note: editing.note || '',
        active: editing.active !== false,
      })
    } else {
      setForm(VAZIO_CUPOM)
    }
  }, [open, editing])

  const set = <K extends keyof CupomFormValues>(k: K, v: CupomFormValues[K]) =>
    setForm((f) => ({ ...f, [k]: v }))

  function toggleAplica(a: CupomAplica, checked: boolean) {
    setForm((f) => ({
      ...f,
      applies_to: checked ? [...f.applies_to, a] : f.applies_to.filter((x) => x !== a),
    }))
  }

  async function salvar() {
    setErro('')
    if (!form.code.trim()) {
      setErro('Informe o código do cupom.')
      return
    }
    if (!Number.isFinite(form.discount_value) || form.discount_value <= 0) {
      setErro('Informe o valor do desconto.')
      return
    }
    if (form.discount_type === 'percent' && form.discount_value > 100) {
      setErro('Desconto em % não pode passar de 100.')
      return
    }
    if (form.applies_to.length === 0) {
      setErro('Marque para o que o cupom vale (Assinaturas, Revistas…).')
      return
    }
    setSaving(true)
    try {
      if (editing) {
        await salvarCupom(editing.id, form)
        toast({ title: 'Cupom atualizado' })
      } else {
        await criarCupom(form)
        toast({ title: 'Cupom criado' })
      }
      onSaved()
      onClose()
    } catch (err) {
      setErro(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar cupom' : 'Novo cupom'}</DialogTitle>
          <DialogDescription>
            Cupons aplicam desconto no checkout; usos são contados por pagamento pago ou pendente
            nas últimas 24h.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="cupom-code">Código</Label>
            <Input
              id="cupom-code"
              value={form.code}
              onChange={(e) => set('code', e.target.value.toUpperCase())}
              placeholder="BEMVINDO10"
              autoComplete="off"
              className="font-mono uppercase"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="cupom-tipo">Tipo de desconto</Label>
            <Select
              value={form.discount_type}
              onValueChange={(v) => set('discount_type', v as 'percent' | 'fixed')}
            >
              <SelectTrigger id="cupom-tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="percent">Percentual (%)</SelectItem>
                <SelectItem value="fixed">Valor fixo (R$)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="cupom-valor">
              {form.discount_type === 'percent' ? 'Desconto (%)' : 'Desconto (R$)'}
            </Label>
            <Input
              id="cupom-valor"
              type="number"
              min={0}
              max={form.discount_type === 'percent' ? 100 : undefined}
              step={form.discount_type === 'percent' ? 1 : 0.01}
              inputMode="decimal"
              value={form.discount_value}
              onChange={(e) => set('discount_value', Number(e.target.value))}
            />
          </div>

          <div className="grid gap-1.5">
            <Label>Vale para</Label>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {APLICA_OPS.map((op) => (
                <label
                  key={op.value}
                  className="flex items-center gap-2 text-sm"
                  htmlFor={`aplica-${op.value}`}
                >
                  <Checkbox
                    id={`aplica-${op.value}`}
                    checked={form.applies_to.includes(op.value)}
                    onCheckedChange={(c) => toggleAplica(op.value, c === true)}
                  />
                  {op.label}
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="cupom-maxuses">Limite de usos</Label>
            <Input
              id="cupom-maxuses"
              type="number"
              min={0}
              inputMode="numeric"
              value={form.max_uses}
              onChange={(e) => set('max_uses', Number(e.target.value))}
            />
            <p className="text-xs text-muted-foreground">0 = ilimitado</p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="cupom-validade">Validade (opcional)</Label>
            <Input
              id="cupom-validade"
              type="date"
              value={form.expires_at}
              onChange={(e) => set('expires_at', e.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="cupom-note">Observação</Label>
            <Input
              id="cupom-note"
              value={form.note}
              onChange={(e) => set('note', e.target.value)}
              placeholder="Ex.: campanha de lançamento"
              autoComplete="off"
            />
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="cupom-ativo"
              checked={form.active}
              onCheckedChange={(c) => set('active', c)}
            />
            <Label htmlFor="cupom-ativo">Ativo</Label>
          </div>

          {erro && <p className="text-sm text-destructive">{erro}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={saving}>
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
