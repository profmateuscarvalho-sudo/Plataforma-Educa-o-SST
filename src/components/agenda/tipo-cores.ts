// Cores por tipo de evento da Agenda SST (bloco de data, selo e destaque).
// Usado pelos cartões da página /agenda-sst e pelo card do Hub.
export const COR_OUTRO = '#6B6659'

const CORES_TIPO: Record<string, string> = {
  Congresso: '#6D4AFF',
  Feira: '#2563EB',
  Seminário: '#0E9F8E',
  Workshop: '#F08A24',
  'Webinar ou live': '#E5484D',
  Curso: '#17784F',
  'Campanha ou data comemorativa': '#E9A800',
  Outro: COR_OUTRO,
}

/** Cor forte do tipo (número do bloco de data e selo). */
export function corDoTipo(tipo: string): string {
  return CORES_TIPO[tipo] ?? COR_OUTRO
}
