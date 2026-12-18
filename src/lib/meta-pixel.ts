// Meta Pixel helper. Nunca lança erro: se o script não carregou (bloqueador, rede), a página segue normal.
export const META_PIXEL_ID = '1700609658388274'

type MetaWindow = Window & { fbq?: (...args: unknown[]) => void }

export function trackMeta(evento: string, dados?: Record<string, unknown>, eventId?: string) {
  try {
    const fbq = (window as MetaWindow).fbq
    if (typeof fbq !== 'function') return
    if (eventId) {
      fbq('track', evento, dados ?? {}, { eventID: eventId })
    } else {
      fbq('track', evento, dados ?? {})
    }
  } catch {
    // rastreamento nunca pode quebrar a página
  }
}
