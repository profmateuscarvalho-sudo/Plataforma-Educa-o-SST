/**
 * Datas da ÁREA DO MENTOR — sessões de mentoria.
 * PocketBase devolve "2026-12-21 16:00:00.000Z" (UTC); exibimos sempre no
 * horário de Brasília (America/Sao_Paulo).
 */

const SP_TIMEZONE = 'America/Sao_Paulo'

/** "2026-12-21 16:00:00.000Z" → "21/12/2026" (Brasília). */
export function formatarDataSessao(dateStr: string | null | undefined): string {
  if (!dateStr) return '-'
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return '-'
  return d.toLocaleDateString('pt-BR', { timeZone: SP_TIMEZONE })
}

/** "2026-12-21 16:00:00.000Z" → "13:00" (Brasília). */
export function formatarHoraSessao(dateStr: string | null | undefined): string {
  if (!dateStr) return '-'
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return '-'
  return d.toLocaleTimeString('pt-BR', {
    timeZone: SP_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Rótulo curto do status da sessão para exibição. */
export function rotuloStatus(status: string): string {
  switch (status) {
    case 'reservado':
      return 'Reservado (aguardando confirmação)'
    case 'confirmado':
      return 'Confirmado'
    case 'cancelado':
      return 'Cancelado'
    case 'concluido':
      return 'Realizada'
    case 'nao_compareceu':
      return 'Não compareceu'
    default:
      return status || '-'
  }
}
