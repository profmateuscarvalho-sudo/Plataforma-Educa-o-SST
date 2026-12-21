// CUPONS (PASSO 4): helpers de cupom nos checkouts do aluno.
// Regra do dono: o front NUNCA calcula o desconto definitivo — valida via
// GET /backend/v1/cupom/validar?code=&product_type= e, na cobrança, envia
// coupon_code no body. O valor exibido aqui (aplicarCupomNoTotal) é só o
// RESUMO visual: o piso de R$ 5,00 e o valor realmente cobrado são do
// servidor.
import pb from '@/lib/pocketbase/client'

export type CupomProductType = 'subscription' | 'magazine' | 'course' | 'mentorship'
export type DiscountType = 'percent' | 'fixed'

export interface CupomValido {
  ok: true
  code: string
  discount_type: DiscountType
  discount_value: number
  label: string
}

/** Erro das rotas de cupom/cobrança: {ok:false,error} no corpo (e.json()) —
 *  extrair de err.response.error || err.data.error, nunca de err.message. */
export function extrairErroCupom(err: unknown): string {
  const e = err as { response?: { error?: unknown }; data?: { error?: unknown }; message?: string }
  const msg = e?.response?.error ?? e?.data?.error
  if (typeof msg === 'string' && msg.trim()) return msg
  if (typeof err === 'string' && err.trim()) return err
  return 'Cupom inválido. Verifique o código e tente novamente.'
}

/** Valida o cupom com o product_type certo de cada checkout
 *  (subscription | magazine | course | mentorship). Devolve o cupom válido
 *  ou lança Error com a mensagem em português vinda da rota. */
export async function validarCupom(
  code: string,
  productType: CupomProductType,
): Promise<CupomValido> {
  const clean = code.trim().toUpperCase()
  if (!clean) throw new Error('Digite o código do cupom.')
  const qs = new URLSearchParams({ code: clean, product_type: productType })
  try {
    const data = await pb.send<{
      ok?: boolean
      code?: string
      discount_type?: string
      discount_value?: number
      label?: string
      error?: string
    }>(`/backend/v1/cupom/validar?${qs.toString()}`, { method: 'GET' })
    if (!data || data.ok === false) throw new Error(extrairErroCupom(data))
    return {
      ok: true,
      code: (data.code || clean).toUpperCase(),
      discount_type: data.discount_type === 'fixed' ? 'fixed' : 'percent',
      discount_value: Number(data.discount_value) || 0,
      label: typeof data.label === 'string' ? data.label : clean,
    }
  } catch (err) {
    throw new Error(extrairErroCupom(err))
  }
}

/** RESUMO VISUAL do cupom sobre um total já calculado (base do servidor).
 *  Piso de R$ 5,00 igual ao do servidor; o valor cobrado na rota de pagamento
 *  é recalculado lá — este número nunca é enviado como preço. */
export function aplicarCupomNoTotal(total: number, cupom: CupomValido | null | undefined): number {
  if (!cupom) return total
  const desconto =
    cupom.discount_type === 'percent' ? total * (cupom.discount_value / 100) : cupom.discount_value
  return Math.max(5, Math.max(0, total - desconto))
}
