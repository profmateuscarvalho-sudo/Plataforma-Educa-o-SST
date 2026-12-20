// Painel Cupons e Vouchers (admin) — helpers de formatação e cópia.
const SITE = 'https://www.educacaosst.com.br'

export function linkVoucher(codigo: string): string {
  return `${SITE}/resgatar?voucher=${encodeURIComponent(codigo)}`
}

export function linkCupom(codigo: string): string {
  return `${SITE}/assinar?cupom=${encodeURIComponent(codigo)}`
}

/** Mensagem WhatsApp do voucher (texto pronto para colar). */
export function msgVoucher(codigo: string, dias: number, plano: string): string {
  const link = linkVoucher(codigo)
  const planoNome = plano === 'ouro' ? 'Ouro' : 'Prata'
  return `Seja bem-vindo à Educação SST! Você ganhou ${dias} dias de acesso ao Plano ${planoNome}. Ative pelo link: ${link} (ou use o código ${codigo} no Hub).`
}

/** Mensagem WhatsApp do cupom ({desconto} na mesma formatação da lista). */
export function msgCupom(codigo: string, descontoFormatado: string): string {
  const link = linkCupom(codigo)
  return `Seja bem-vindo à Educação SST! Use o cupom ${codigo} e ganhe ${descontoFormatado}: ${link}`
}

/** navigator.clipboard com fallback (textarea + execCommand) para http/antigos. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto)
      return true
    }
  } catch (_) {
    // cai para o fallback
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = texto
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch (_) {
    return false
  }
}

/** Data YYYY-MM-DD (ou ISO) -> DD/MM/AAAA, civil, sem deslocamento de fuso. */
export function dataCurta(valor: string): string {
  const ymd = (valor || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '—'
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}
