// Agenda SST — leitura PÚBLICA da coleção sst_agenda (sem login).
// A listRule pública só libera status='publicado', então o cliente NUNCA pede
// campos restritos: pede status='publicado' e só os campos que a regra cobre.
// Helpers de "Adicionar à agenda" (Google Agenda em template e .ics gerado no
// client) também vivem aqui.
//
// DATAS = DATA PURA (AAAA-MM-DD). O PocketBase grava e devolve start_date/
// end_date como meia-noite UTC do dia; converter para Date local desloca o dia
// (27/11 vira 26 NOV no fuso de Brasília). Por isso TODA leitura aqui passa por
// parteData() (só a parte AAAA-MM-DD da string) e toda comparação/ordenação usa
// a própria string AAAA-MM-DD — nunca new Date(iso).
import pb from '@/lib/pocketbase/client'

export const AGENDA_TIPOS = [
  'Congresso',
  'Feira',
  'Seminário',
  'Workshop',
  'Webinar ou live',
  'Curso',
  'Campanha ou data comemorativa',
  'Outro',
] as const

export const AGENDA_MODALIDADES = ['Presencial', 'Online', 'Híbrido'] as const

export interface EventoAgenda {
  id: string
  title: string
  organizer: string
  type: string
  start_date: string
  end_date: string
  mode: string
  city: string
  uf: string
  venue: string
  link: string
  price: string
  featured: boolean
  description: string
}

// Campos públicos da coleção (nenhum restrito à regra de listagem).
const CAMPOS = [
  'id',
  'title',
  'organizer',
  'type',
  'start_date',
  'end_date',
  'mode',
  'city',
  'uf',
  'venue',
  'link',
  'price',
  'featured',
  'description',
].join(',')

/** Parte AAAA-MM-DD de uma data vinda do banco (meia-noite UTC) — DATA PURA. */
export function parteData(iso: string): string {
  return (iso || '').slice(0, 10)
}

/** Data de HOJE em AAAA-MM-DD local (sem UTC). */
export function hojeISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
}

/** Eventos publicados futuros/em andamento (start OU end >= hoje), CRESCENTE. */
export async function listarProximosEventos(): Promise<EventoAgenda[]> {
  const hoje = hojeISO()
  const lista = await pb.collection('sst_agenda').getList<EventoAgenda>(1, 200, {
    filter: `status='publicado' && (start_date>='${hoje}' || (end_date!='' && end_date>='${hoje}'))`,
    sort: 'start_date',
    fields: CAMPOS,
  })
  return lista.items
    .filter((e) => parteData(e.start_date) >= hoje || (e.end_date && parteData(e.end_date) >= hoje))
    .sort((a, b) => parteData(a.start_date).localeCompare(parteData(b.start_date)))
}

/** Eventos publicados passados (end_date — ou start — antes de hoje), DECRESCENTE. */
export async function listarEventosPassados(): Promise<EventoAgenda[]> {
  const hoje = hojeISO()
  const lista = await pb.collection('sst_agenda').getList<EventoAgenda>(1, 200, {
    filter: `status='publicado' && (end_date!='' && end_date<'${hoje}' || (end_date='' && start_date<'${hoje}'))`,
    sort: '-start_date',
    fields: CAMPOS,
  })
  return lista.items
    .filter((e) => (e.end_date ? parteData(e.end_date) : parteData(e.start_date)) < hoje)
    .sort((a, b) => parteData(b.start_date).localeCompare(parteData(a.start_date)))
}

// ---------- Datas (sempre a partir da parte AAAA-MM-DD) ----------

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]
const MESES_ABREV = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
]

/** Interpreta "AAAA-MM-DD" sem fuso: [ano, mês(0-based), dia]. */
function deISO(pura: string): [number, number, number] {
  const [y, m, d] = pura.split('-').map(Number)
  return [y, m - 1, d]
}

/** "Janeiro de 2027" — data pura, sem conversão de fuso. */
export function cabecalhoMes(iso: string): string {
  const [y, m] = deISO(parteData(iso))
  return `${MESES[m]} de ${y}`
}

/**
 * Rótulo do bloco de data do cartão: dia grande + mês abreviado ("28" + "Abr");
 * evento de VÁRIOS dias no mesmo mês mostra o intervalo ("1" + "–30" ou "1–30");
 * atravessando meses mostra mês–mês ("MAR–NOV") em vez do dia.
 */
export function rotuloBlocoData(e: EventoAgenda): {
  dia: string
  mes: string
  variosDias: boolean
  atravesaMes: boolean
} {
  const inicio = parteData(e.start_date)
  const [ay, am, ad] = deISO(inicio)
  const fim = e.end_date ? parteData(e.end_date) : ''
  if (!fim || fim === inicio) {
    return { dia: String(ad), mes: MESES_ABREV[am], variosDias: false, atravesaMes: false }
  }
  const [by, bm, bd] = deISO(fim)
  if (ay === by && am === bm) {
    return {
      dia: `${ad}–${bd}`,
      mes: MESES_ABREV[am],
      variosDias: true,
      atravesaMes: false,
    }
  }
  return {
    dia: '',
    mes: `${MESES_ABREV[am]}–${MESES_ABREV[bm]}`,
    variosDias: true,
    atravesaMes: true,
  }
}

/** Dia grande + mês abreviado ("28" + "Abr"). */
export function diaMesAbreviado(iso: string): { dia: string; mes: string } {
  const [, m, d] = deISO(parteData(iso))
  return { dia: String(d), mes: MESES_ABREV[m] }
}

/** "28–30" quando o evento tem end_date em outro dia; só "28" quando não. */
export function rotuloDias(e: EventoAgenda): string {
  const [ay, am, ad] = deISO(parteData(e.start_date))
  if (!e.end_date) return String(ad)
  const [by, bm, bd] = deISO(parteData(e.end_date))
  if (ay === by && am === bm && ad === bd) return String(ad)
  if (ay === by && am === bm) return `${ad}–${bd}`
  return `${ad} ${MESES_ABREV[am]} – ${bd} ${MESES_ABREV[bm]}`
}

/** Chave do mês "AAAA-M" (0-based) a partir da data pura. */
export function chaveMes(iso: string): string {
  const [y, m] = deISO(parteData(iso))
  return `${y}-${m}`
}

/**
 * Agrupa por mês (chave YYYY-M) mantendo featured primeiro dentro do grupo.
 * decrescente=true (eventos passados): meses mais recentes primeiro e eventos
 * do mês em ordem decrescente de data.
 */
export function agruparPorMes(
  eventos: EventoAgenda[],
  decrescente = false,
): { chave: string; cabecalho: string; eventos: EventoAgenda[] }[] {
  const mapa = new Map<string, EventoAgenda[]>()
  for (const e of eventos) {
    const chave = chaveMes(e.start_date)
    if (!mapa.has(chave)) mapa.set(chave, [])
    mapa.get(chave)!.push(e)
  }
  return [...mapa.entries()]
    .sort((a, b) => {
      const [ay, am] = a[0].split('-').map(Number)
      const [by, bm] = b[0].split('-').map(Number)
      const ordem = ay === by ? am - bm : ay - by
      return decrescente ? -ordem : ordem
    })
    .map(([chave, lista]) => ({
      chave,
      cabecalho: cabecalhoMes(lista[0].start_date),
      eventos: [...lista].sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1
        const cmp = parteData(a.start_date).localeCompare(parteData(b.start_date))
        return decrescente ? -cmp : cmp
      }),
    }))
}

// ---------- Adicionar à agenda ----------

/** Data pura "AAAAMMDD" — sem deslocamento de fuso (dia inteiro). */
function diaICS(iso: string): string {
  return parteData(iso).replace(/-/g, '')
}

function fimDoEvento(e: EventoAgenda): string {
  if (!e.end_date) return diaICS(e.start_date)
  // DTEND de dia inteiro é EXCLUSIVA: multi-dia soma 1 dia na data pura.
  const [y, m, d] = deISO(parteData(e.end_date))
  const ini = parteData(e.start_date)
  if (parteData(e.end_date) === ini) return diaICS(ini)
  const fim = new Date(Date.UTC(y, m, d + 1))
  return `${fim.getUTCFullYear()}${String(fim.getUTCMonth() + 1).padStart(2, '0')}${String(
    fim.getUTCDate(),
  ).padStart(2, '0')}`
}

/** Link do Google Calendar (template oficial, dates AAAAMMDD/AAAAMMDD). */
export function linkGoogleAgenda(e: EventoAgenda): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${diaICS(e.start_date)}/${fimDoEvento(e)}`,
    details: [e.description, e.link].filter(Boolean).join('\n\n'),
    location: localEvento(e),
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** Baixa um arquivo .ics gerado no client (all-day, DTSTART/DTEND;VALUE=DATE). */
export function baixarIcs(e: EventoAgenda): void {
  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EducacaoSST//Agenda SST//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.id}@agenda-sst.educacaosst`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${diaICS(e.start_date)}`,
    `DTEND;VALUE=DATE:${fimDoEvento(e)}`,
    `SUMMARY:${e.title}`,
    e.organizer ? `ORGANIZER:${e.organizer}` : '',
    e.description ? `DESCRIPTION:${e.description}` : '',
    e.link ? `URL:${e.link}` : '',
    `LOCATION:${localEvento(e)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean)
  const blob = new Blob([linhas.join('\r\n')], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `agenda-sst-${e.id}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** "São Paulo – SP" ou "Online" (sem cidade/UF o selo cai para a modalidade). */
export function localEvento(e: EventoAgenda): string {
  if (e.mode === 'Online' && !e.city) return 'Online'
  const partes = [e.city?.trim(), e.uf?.trim()].filter(Boolean)
  return partes.length ? partes.join(' – ') : e.mode || ''
}
