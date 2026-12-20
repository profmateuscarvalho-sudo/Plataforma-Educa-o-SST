// Agenda SST — leitura PÚBLICA da coleção sst_agenda (sem login).
// A listRule pública só libera status='publicado', então o cliente NUNCA pede
// campos restritos: pede status='publicado' e só os campos que a regra cobre.
// Helpers de "Adicionar à agenda" (Google Agenda em template e .ics gerado no
// client) também vivem aqui.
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

const HOJE = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

const fimDoDia = (iso: string) => {
  // end_date vem como meia-noite UTC do dia; considera o dia inteiro.
  const d = new Date(iso)
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

/** Eventos publicados futuros/em andamento (start OU end >= hoje). */
export async function listarProximosEventos(): Promise<EventoAgenda[]> {
  const hoje = HOJE().toISOString().replace('T', ' ').slice(0, 19)
  const lista = await pb.collection('sst_agenda').getList<EventoAgenda>(1, 200, {
    filter: `status='publicado' && (start_date>='${hoje}' || (end_date!='' && end_date>='${hoje}'))`,
    sort: 'start_date',
    fields: CAMPOS,
  })
  return lista.items.filter(
    (e) =>
      new Date(e.start_date).getTime() >= HOJE().getTime() ||
      fimDoDia(e.end_date) >= HOJE().getTime(),
  )
}

/** Eventos publicados passados (end_date — ou start — antes de hoje). */
export async function listarEventosPassados(): Promise<EventoAgenda[]> {
  const hoje = HOJE().toISOString().replace('T', ' ').slice(0, 19)
  const lista = await pb.collection('sst_agenda').getList<EventoAgenda>(1, 200, {
    filter: `status='publicado' && (end_date!='' && end_date<'${hoje}' || (end_date='' && start_date<'${hoje}'))`,
    sort: '-start_date',
    fields: CAMPOS,
  })
  return lista.items.filter(
    (e) =>
      (e.end_date ? fimDoDia(e.end_date) : new Date(e.start_date).getTime()) < HOJE().getTime(),
  )
}

// ---------- Datas ----------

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

/** "Janeiro de 2027" — fuso local (o seed grava meia-noite UTC do dia). */
export function cabecalhoMes(iso: string): string {
  const d = new Date(iso)
  return `${MESES[d.getMonth()]} de ${d.getFullYear()}`
}

/** Dia grande + mês abreviado ("28" + "Abr"). */
export function diaMesAbreviado(iso: string): { dia: string; mes: string } {
  const d = new Date(iso)
  return { dia: String(d.getDate()), mes: MESES_ABREV[d.getMonth()] }
}

/** "28–30" quando o evento tem end_date em outro dia; só "28" quando não. */
export function rotuloDias(e: EventoAgenda): string {
  const ini = new Date(e.start_date)
  if (!e.end_date) return String(ini.getDate())
  const fim = new Date(e.end_date)
  if (fim.getTime() === ini.getTime()) return String(ini.getDate())
  if (ini.getMonth() === fim.getMonth()) return `${ini.getDate()}–${fim.getDate()}`
  return `${ini.getDate()} ${MESES_ABREV[ini.getMonth()]} – ${fim.getDate()} ${MESES_ABREV[fim.getMonth()]}`
}

/** Agrupa por mês (chave YYYY-M) mantendo featured primeiro dentro do grupo. */
export function agruparPorMes(
  eventos: EventoAgenda[],
): { chave: string; cabecalho: string; eventos: EventoAgenda[] }[] {
  const mapa = new Map<string, EventoAgenda[]>()
  for (const e of eventos) {
    const d = new Date(e.start_date)
    const chave = `${d.getFullYear()}-${d.getMonth()}`
    if (!mapa.has(chave)) mapa.set(chave, [])
    mapa.get(chave)!.push(e)
  }
  return [...mapa.entries()]
    .sort((a, b) => {
      const [ay, am] = a[0].split('-').map(Number)
      const [by, bm] = b[0].split('-').map(Number)
      return ay === by ? am - by : ay - by
    })
    .map(([chave, lista]) => ({
      chave,
      cabecalho: cabecalhoMes(lista[0].start_date),
      eventos: [...lista].sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1
        return new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
      }),
    }))
}

// ---------- Adicionar à agenda ----------

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Data LOCAL "AAAAMMDD" (o seed grava meia-noite UTC do dia do evento). */
function diaLocal(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`
}

function fimDoEvento(e: EventoAgenda): string {
  if (!e.end_date) return diaLocal(e.start_date)
  const fim = new Date(e.end_date)
  // Evento de 1 dia: ICS aceita o mesmo dia; multi-dia: soma 1 dia no fim.
  const mesmoDia = fim.getTime() === new Date(e.start_date).getTime()
  const d = new Date(fim)
  if (!mesmoDia) d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`
}

/** Link do Google Calendar (template oficial, dates AAAAMMDD/AAAAMMDD). */
export function linkGoogleAgenda(e: EventoAgenda): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${diaLocal(e.start_date)}/${fimDoEvento(e)}`,
    details: [e.description, e.link].filter(Boolean).join('\n\n'),
    location: localEvento(e),
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** Baixa um arquivo .ics gerado no client (all-day, DTDATE; VALUE=DATE). */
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
    `DTSTART;VALUE=DATE:${diaLocal(e.start_date)}`,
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
