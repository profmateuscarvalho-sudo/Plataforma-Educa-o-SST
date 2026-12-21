// CUPOM DE DESCONTO — cliente do endpoint GET /backend/v1/cupom/validar
// (pb_hooks/cupons.js). O front NUNCA decide o valor final: só valida o cupom
// para exibir o resumo e envia `coupon_code` na cobrança — o servidor
// recalcula tudo (percentual/fixed, mínimo R$ 5, parcelas).

export type CupomProductType = 'subscription' | 'magazine' | 'course' | 'mentorship'

export interface CupomValido {
  code: string
  discount_type: 'percent' | 'fixed'
  discount_value: number
  label: string
}

export async function validarCupom(
  code: string,
  productType: CupomProductType,
): Promise<CupomValido> {
  const clean = code.trim()
  const res = await pbAppSend<
    Partial<{
      ok: boolean
      code: string
      discount_type: string
      discount_value: number
      label: string
    }>
  >(`/backend/v1/cupom/validar?code=${encodeURIComponent(clean)}&product_type=${productType}`)
  if (!res || res.ok === false) {
    throw new Error('Cupom inválido')
  }
  return {
    code: String(res.code || clean).toUpperCase(),
    discount_type: res.discount_type === 'fixed' ? 'fixed' : 'percent',
    discount_value: Number(res.discount_value) || 0,
    label: String(res.label || ''),
  }
}

// Apenas para EXIBIÇÃO do resumo antes de pagar — o servidor aplica a regra
// definitiva (mesma matemática: percentual/fixed sobre o total, piso R$ 5).
export function aplicarCupomNoTotal(total: number, cupom: CupomValido): number {
  const bruto =
    cupom.discount_type === 'fixed'
      ? total - cupom.discount_value
      : total * (1 - cupom.discount_value / 100)
  return Math.max(5, Math.round(bruto * 100) / 100)
}

export function extrairErroCupom(e: any): string {
  // A rota devolve erros como { ok:false, error: "Cupom inválido" } — o client
  // PocketBase coloca o corpo em err.response (ou err.data).
  const msg =
    e?.response?.error ||
    e?.data?.error ||
    e?.response?.message ||
    e?.data?.message ||
    (typeof e?.message === 'string' &&
    e.message !== 'Failed to fetch' &&
    !e.message.includes('400') &&
    !e.message.includes('404')
      ? e.message
      : null)
  return msg || 'Não foi possível validar o cupom. Tente novamente.'
}

// pb é export default (não {pb}) em lib/pocketbase/client.ts
import pb from '@/lib/pocketbase/client'

async function pbAppSend<T>(path: string): Promise<T | null> {
  return pb.send<T>(path, { method: 'GET' })
}
