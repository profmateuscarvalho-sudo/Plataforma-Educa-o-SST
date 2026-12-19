// Parâmetros de atribuição (Meta/Google) preservados entre as telas do fluxo
// de compra avulsa de revista: botão "Comprar esta edição" → cadastro → login.
const ATTRIBUTION_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
] as const

/** Reaproveita os parâmetros de atribuição da URL atual em uma rota destino. */
export function withUtms(basePath: string, currentSearch: string): string {
  const params = new URLSearchParams(currentSearch)
  const out = new URLSearchParams()
  ATTRIBUTION_KEYS.forEach((key) => {
    const value = params.get(key)
    if (value) out.set(key, value)
  })
  const qs = out.toString()
  if (!qs) return basePath
  return `${basePath}${basePath.includes('?') ? '&' : '?'}${qs}`
}
