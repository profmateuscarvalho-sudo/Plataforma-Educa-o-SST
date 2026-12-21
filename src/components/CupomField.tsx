// Campo de cupom reutilizável — PASSO 4 dos Cupons e Vouchers.
// Usado em SubscriptionCheckoutModal (product_type=subscription) e CheckoutModal
// (magazine/course/mentorship). O front NUNCA calcula o valor final: valida via
// GET /backend/v1/cupom/validar e exibe o resumo (label/discount_type/value);
// o total com desconto é o que a rota de cobrança retorna/grava.
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertCircle, Loader2, Tag, TicketPercent, X } from 'lucide-react'
import {
  validarCupom,
  extrairErroCupom,
  type CupomValido,
  type CupomProductType,
} from '@/lib/cupom-checkout'

interface CupomFieldProps {
  productType: CupomProductType
  cupom: CupomValido | null
  onAplicar: (cupom: CupomValido) => void
  onRemover: () => void
}

export function CupomField({ productType, cupom, onAplicar, onRemover }: CupomFieldProps) {
  const [aberto, setAberto] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [validando, setValidando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const aplicar = async () => {
    const clean = codigo.trim().toUpperCase()
    if (!clean) {
      setErro('Digite o código do cupom.')
      return
    }
    setValidando(true)
    setErro(null)
    try {
      const res = await validarCupom(clean, productType)
      onAplicar(res)
      setAberto(false)
      setCodigo('')
    } catch (err: any) {
      setErro(extrairErroCupom(err))
    } finally {
      setValidando(false)
    }
  }

  const remover = () => {
    setCodigo('')
    setErro(null)
    onRemover()
  }

  if (cupom) {
    return (
      <div
        className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2"
        data-testid="cupom-aplicado"
      >
        <div className="flex min-w-0 items-center gap-2">
          <Tag className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-emerald-800">
              {cupom.code}
              {cupom.label ? ` · ${cupom.label}` : ''}
            </p>
            <p className="text-[11px] text-emerald-700">Cupom aplicado</p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={remover}
          className="h-7 shrink-0 px-2 text-emerald-800 hover:bg-emerald-100 hover:text-emerald-900"
          aria-label="Remover cupom"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="ml-1 text-xs">remover</span>
        </Button>
      </div>
    )
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded"
      >
        <TicketPercent className="h-4 w-4" aria-hidden="true" />
        Tenho um cupom
      </button>
    )
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <label htmlFor={`cupom-input-${productType}`} className="mb-1.5 block text-xs font-medium">
        Código do cupom
      </label>
      <div className="flex gap-2">
        <Input
          id={`cupom-input-${productType}`}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase())}
          placeholder="EX: DESCONTO10"
          className="h-9 font-mono tracking-wider uppercase"
          autoComplete="off"
          maxLength={30}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              aplicar()
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          className="h-9 shrink-0"
          onClick={aplicar}
          disabled={validando}
        >
          {validando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : 'Aplicar'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 shrink-0"
          onClick={() => {
            setAberto(false)
            setErro(null)
          }}
          aria-label="Cancelar cupom"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      {erro && (
        <p className="mt-1.5 flex items-start gap-1 text-xs text-destructive" role="alert">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          {erro}
        </p>
      )}
    </div>
  )
}

export default CupomField
