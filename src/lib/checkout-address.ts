/**
 * Antifraude iPag — dados de cobrança coletados no checkout do CARTÃO.
 *
 * O endereço é preenchido com consulta ao ViaCEP (API pública) a partir do
 * CEP, e vai ao backend na rota de pagamento existente — quem monta e envia
 * o payload ao iPag é SEMPRE o servidor (pb_hooks). O Pix NUNCA envia
 * endereço: o servidor descarta `customer.address` fora do cartão.
 */

export interface CardAddress {
  zip_code: string
  street: string
  number: string
  district: string
  city: string
  state: string
}

export const emptyCardAddress = (): CardAddress => ({
  zip_code: '',
  street: '',
  number: '',
  district: '',
  city: '',
  state: '',
})

/** Monta o objeto `customer.address` (payload do iPag) a partir do formulário. */
export function buildCustomerAddress(a: CardAddress) {
  return {
    zip_code: a.zip_code.replace(/\D/g, ''),
    street: a.street.trim(),
    number: a.number.trim(),
    district: a.district.trim(),
    city: a.city.trim(),
    state: a.state.trim().toUpperCase().slice(0, 2),
  }
}

/** 00000000 → 00000-000 */
export function formatCep(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8)
  if (d.length > 5) return d.slice(0, 5) + '-' + d.slice(5)
  return d
}

export interface ViaCepResult {
  street: string
  district: string
  city: string
  state: string
}

/** Consulta o ViaCEP; devolve null para CEP inexistente ou falha. */
export async function lookupCep(cep: string): Promise<ViaCepResult | null> {
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, '')}/json/`)
    if (!res.ok) return null
    const data = await res.json()
    if (!data || data.erro) return null
    return {
      street: String(data.logradouro || ''),
      district: String(data.bairro || ''),
      city: String(data.localidade || ''),
      state: String(data.uf || ''),
    }
  } catch {
    return null
  }
}

/**
 * Session id do dispositivo para o antifraude do iPag: id anônimo e estável
 * por sessão do navegador (sessionStorage). Sem dados pessoais.
 */
export function getAddressSessionId(): string {
  try {
    let id = sessionStorage.getItem('ipag_session_id')
    if (!id) {
      const c = globalThis.crypto as Crypto | undefined
      id =
        c && typeof c.randomUUID === 'function'
          ? c.randomUUID()
          : 's' + Date.now() + Math.random().toString(36).slice(2)
      sessionStorage.setItem('ipag_session_id', id)
    }
    return id
  } catch {
    return ''
  }
}
