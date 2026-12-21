// Painel "Empresas parceiras" (admin) — formulário de criação/edição.
// Gravação direta na coleção partner_companies (regras só-admin); a validação
// (domínio pessoal recusado) vive no hook do backend — a mensagem do servidor
// aparece no rodapé do formulário.
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { X } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  criarEmpresa,
  normalizarDominio,
  salvarEmpresa,
  type EmpresaFormValues,
  type EmpresaItem,
  type PlanTier,
} from '@/services/admin-empresas'
import { getErrorMessage } from '@/lib/form-errors'

const VAZIO: EmpresaFormValues = {
  name: '',
  domains: [],
  plan_tier: 'prata',
  contract_end_date: '',
  seats: 0,
  active: true,
  notes: '',
}

interface Props {
  open: boolean
  onClose: () => void
  /** recarrega a lista depois de salvar */
  onSaved: () => void
  editing: EmpresaItem | null
}

/** Campo de domínios em chips: "senacsp.edu.br" vira chip "@senacsp.edu.br". */
function DominiosChips({
  dominios,
  onChange,
}: {
  dominios: string[]
  onChange: (prox: string[]) => void
}) {
  const [digitando, setDigitando] = useState('')

  function confirmar(valor: string) {
    const d = normalizarDominio(valor)
    if (!d) return
    if (!dominios.includes(d)) onChange([...dominios, d])
    setDigitando('')
  }

  return (
    <div>
      <div className="flex gap-2">
        <Input
          id="empresa-dominios"
          value={digitando}
          onChange={(e) => setDigitando(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              confirmar(digitando)
            } else if (e.key === 'Backspace' && digitando === '' && dominios.length > 0) {
              onChange(dominios.slice(0, -1))
            }
          }}
          onBlur={() => confirmar(digitando)}
          placeholder="ex.: senacsp.edu.br (Enter para adicionar)"
          autoComplete="off"
        />
        <Button type="button" variant="outline" onClick={() => confirmar(digitando)}>
          Adicionar
        </Button>
      </div>
      {dominios.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {dominios.map((d) => (
            <Badge
              key={d}
              variant="outline"
              className="gap-1 py-1 pr-1 font-mono text-xs font-normal"
            >
              @{d}
              <button
                type="button"
                onClick={() => onChange(dominios.filter((x) => x !== d))}
                aria-label={`Remover domínio ${d}`}
                className="ml-0.5 rounded-full p-0.5 hover:bg-slate-200"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        Aceita e-mails que terminem exatamente com um destes domínios.
      </p>
    </div>
  )
}

export function EmpresaFormDialog({ open, onClose, onSaved, editing }: Props) {
  const { toast } = useToast()
  const [form, setForm] = useState<EmpresaFormValues>(VAZIO)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!open) return
    setErro('')
    if (editing) {
      setForm({
        name: editing.name || '',
        domains: (editing.domains || '')
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
        plan_tier: (editing.plan_tier === 'ouro' ? 'ouro' : 'prata') as PlanTier,
        contract_end_date: (editing.contract_end_date || '').slice(0, 10),
        seats: Number(editing.seats) || 0,
        active: editing.active !== false,
        notes: editing.notes || '',
      })
    } else {
      setForm(VAZIO)
    }
  }, [open, editing])

  const set = <K extends keyof EmpresaFormValues>(k: K, v: EmpresaFormValues[K]) =>
    setForm((f) => ({ ...f, [k]: v }))

  async function salvar() {
    setErro('')
    if (!form.name.trim()) {
      setErro('Informe o nome da empresa.')
      return
    }
    if (form.domains.length === 0) {
      setErro('Adicione pelo menos um domínio de e-mail.')
      return
    }
    setSaving(true)
    try {
      if (editing) {
        await salvarEmpresa(editing.id, form)
        toast({ title: 'Empresa atualizada' })
      } else {
        await criarEmpresa(form)
        toast({ title: 'Empresa criada' })
      }
      onSaved()
      onClose()
    } catch (err) {
      // Mensagem do servidor (ex.: domínio pessoal recusado pelo hook).
      setErro(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar empresa' : 'Nova empresa'}</DialogTitle>
          <DialogDescription>
            Funcionários com e-mail confirmado em um dos domínios recebem o plano selecionado
            automaticamente.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="empresa-nome">Nome da empresa</Label>
            <Input
              id="empresa-nome"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Ex.: Senac SP"
              autoComplete="off"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="empresa-dominios">Domínios de e-mail</Label>
            <DominiosChips dominios={form.domains} onChange={(prox) => set('domains', prox)} />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="empresa-plano">Plano</Label>
            <Select value={form.plan_tier} onValueChange={(v) => set('plan_tier', v as PlanTier)}>
              <SelectTrigger id="empresa-plano">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="prata">Prata</SelectItem>
                <SelectItem value="ouro">Ouro</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="empresa-contrato">Fim do contrato (opcional)</Label>
            <Input
              id="empresa-contrato"
              type="date"
              value={form.contract_end_date}
              onChange={(e) => set('contract_end_date', e.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="empresa-vagas">Vagas de acesso</Label>
            <Input
              id="empresa-vagas"
              type="number"
              min={0}
              inputMode="numeric"
              value={form.seats}
              onChange={(e) => set('seats', Number(e.target.value))}
            />
            <p className="text-xs text-muted-foreground">
              0 = ilimitado. Ao encher, novos cadastros ficam em fila de espera.
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="empresa-notes">Observações</Label>
            <Input
              id="empresa-notes"
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder="Ex.: contrato 2025-014, contato financeiro…"
              autoComplete="off"
            />
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="empresa-ativo"
              checked={form.active}
              onCheckedChange={(c) => set('active', c)}
            />
            <Label htmlFor="empresa-ativo">Ativa</Label>
          </div>

          {erro && <p className="text-sm text-destructive">{erro}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={saving}>
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
