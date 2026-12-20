// Cartões da Agenda SST. EventoCard é o cartão compacto da página /agenda-sst
// (grade de 2 colunas no desktop); EventoLinhaHub é a linha compacta do card
// "Agenda SST" do Hub. Ambos usam o mesmo bloco de data colorido por tipo.
// Datas são sempre data pura (AAAA-MM-DD) via os helpers de sst-agenda.ts.
import { CalendarDays, ExternalLink } from 'lucide-react'
import {
  baixarIcs,
  linkGoogleAgenda,
  localEvento,
  rotuloBlocoData,
  rotuloDias,
  type EventoAgenda,
} from '@/services/sst-agenda'
import { corDoTipo } from '@/components/agenda/tipo-cores'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** Bloco de data 56px: fundo suave + número forte na cor do tipo. */
export function BlocoData({
  evento,
  compacto = false,
}: {
  evento: EventoAgenda
  compacto?: boolean
}) {
  const cor = corDoTipo(evento.type)
  const { dia, mes, variosDias, atravesaMes } = rotuloBlocoData(evento)
  const mostraMes = atravesaMes // atravessa meses: "MAR–NOV" no lugar do dia
  return (
    <div
      className={
        'flex shrink-0 flex-col items-center justify-center rounded-[12px] ' +
        (compacto ? 'h-10 w-10' : 'h-14 w-14')
      }
      style={{ background: `${cor}1F`, color: cor }}
      aria-hidden="true"
    >
      <span
        className={
          (compacto
            ? 'text-[15px] font-extrabold leading-none'
            : 'text-[20px] font-extrabold leading-none') +
          (variosDias && !mostraMes ? ' tracking-tight' : '')
        }
      >
        {mostraMes ? mes : dia}
      </span>
      {!mostraMes && (
        <span className="mt-0.5 text-[9.5px] font-bold uppercase tracking-wide">{mes}</span>
      )}
    </div>
  )
}

/** Selo do tipo na cor do tipo. */
function SeloTipo({ tipo }: { tipo: string }) {
  const cor = corDoTipo(tipo)
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide"
      style={{ background: `${cor}1F`, color: cor }}
    >
      {tipo}
    </span>
  )
}

export function EventoCard({ evento }: { evento: EventoAgenda }) {
  const local = localEvento(evento)
  const gratuito = evento.price === 'Gratuito'
  const periodo = rotuloDias(evento)
  return (
    <article
      className={
        'group flex h-full min-h-[110px] gap-3.5 rounded-[16px] border bg-white p-3.5 transition-shadow hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(28,27,24,0.09)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 ' +
        (evento.featured ? 'border-2 border-[#F5B800]' : 'border-[#ECE6D8]')
      }
    >
      <BlocoData evento={evento} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-1.5">
          <SeloTipo tipo={evento.type} />
          {evento.featured && (
            <span className="inline-flex items-center rounded-full bg-[#FFF4CC] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#8A6A10]">
              Destaque
            </span>
          )}
        </div>
        <h3 className="mt-1.5 line-clamp-2 text-[15px] font-bold leading-snug text-[#1C1B18]">
          {evento.title}
        </h3>
        <p className="mt-auto pt-1.5 text-[12.5px] leading-snug text-[#5C574C]">
          <span className="sr-only">{periodo}. </span>
          {[evento.organizer, local].filter(Boolean).join(' · ')}
          {gratuito && (
            <span className="font-bold text-[#17784F]">
              {evento.organizer || local ? ' · ' : ''}Gratuito
            </span>
          )}
        </p>
        <div className="mt-2 flex items-center gap-3">
          {evento.link && (
            <a
              href={evento.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#1F3A2E] underline underline-offset-2 hover:text-[#17784F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] rounded-sm"
            >
              Mais informações
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span className="sr-only">(abre em nova aba)</span>
            </a>
          )}
          <AdicionarAgenda evento={evento} />
        </div>
      </div>
    </article>
  )
}

/** "Adicionar à agenda": botão-ícone de calendário com tooltip e menu (Google / .ics). */
export function AdicionarAgenda({ evento }: { evento: EventoAgenda }) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="ml-auto h-8 w-8 rounded-full border-[#E6E0D2] text-[#1F3A2E] focus-visible:ring-[#1C1B18]"
              aria-label={`Adicionar "${evento.title}" à agenda`}
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Adicionar à agenda</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <a href={linkGoogleAgenda(evento)} target="_blank" rel="noopener noreferrer">
            Google Agenda
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => baixarIcs(evento)}>Baixar arquivo .ics</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Linha compacta do card "Agenda SST" do Hub (mesmo bloco de data por tipo). */
export function EventoLinhaHub({ evento }: { evento: EventoAgenda }) {
  const local = localEvento(evento)
  return (
    <li className="flex items-center gap-3 border-b border-[#EEE9DC] py-2.5 last:border-b-0">
      <BlocoData evento={evento} compacto />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-bold leading-tight text-[#1C1B18]">
          {evento.title}
        </p>
        <p className="truncate text-[12px] text-[#5C574C]">
          <span className="sr-only">{rotuloDias(evento)}. </span>
          {[evento.type, local].filter(Boolean).join(' · ')}
        </p>
      </div>
    </li>
  )
}
