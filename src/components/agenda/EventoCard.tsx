// Cartão de evento da Agenda SST — bloco de data com dia grande + mês
// abreviado ("28–30" em multi-dia), título, organizador, selos de
// tipo/modalidade/Gratuito, cidade-UF ou Online, "Mais informações" (link do
// evento em nova aba) e "Adicionar à agenda" com menu (Google Agenda / .ics).
// Featured: borda amarela (aparece no topo do grupo — ordem vem do serviço).
import { Link } from 'react-router-dom'
import { CalendarPlus, ExternalLink } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { EventoAgenda } from '@/services/sst-agenda'
import {
  baixarIcs,
  diaMesAbreviado,
  linkGoogleAgenda,
  localEvento,
  rotuloDias,
} from '@/services/sst-agenda'

function Selo({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-[#F4F1E8] px-2.5 py-0.5 text-[11px] font-semibold text-[#5F5A4F]">
      {children}
    </span>
  )
}

export function EventoCard({ evento }: { evento: EventoAgenda }) {
  const { dia, mes } = diaMesAbreviado(evento.start_date)
  const temLink = Boolean(evento.link)
  return (
    <article
      className={
        'flex gap-4 rounded-[16px] border bg-white p-4 transition-shadow hover:shadow-[0_10px_24px_rgba(28,27,24,0.08)] sm:gap-5 sm:p-5 ' +
        (evento.featured ? 'border-[#FDBE2D] border-2' : 'border-[#E6E0D2]')
      }
    >
      {/* Bloco de data: dia grande + mês abreviado (multi-dia: "28–30") */}
      <div
        className={
          'flex h-[74px] w-[74px] shrink-0 flex-col items-center justify-center rounded-[12px] px-1 text-center ' +
          (evento.featured ? 'bg-[#FFF4D6]' : 'bg-[#F4F1E8]')
        }
        aria-hidden="true"
      >
        <span className="text-[22px] font-bold leading-none text-[#1C1B18]">
          {rotuloDias(evento)}
        </span>
        <span className="mt-1 text-[11px] font-bold uppercase tracking-wide text-[#8A8375]">
          {mes}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {evento.type && <Selo>{evento.type}</Selo>}
          {evento.mode && <Selo>{evento.mode}</Selo>}
          {evento.price === 'Gratuito' && (
            <span className="inline-flex items-center rounded-full bg-[#E3F1E8] px-2.5 py-0.5 text-[11px] font-bold text-[#2E6B4F]">
              Gratuito
            </span>
          )}
          {evento.featured && (
            <span className="inline-flex items-center rounded-full bg-[#FDBE2D] px-2.5 py-0.5 text-[11px] font-bold text-[#1C1B18]">
              Destaque
            </span>
          )}
        </div>

        <h3 className="mt-1.5 text-[17px] font-bold leading-snug text-[#1C1B18]">{evento.title}</h3>
        {evento.organizer && (
          <p className="mt-0.5 text-[13px] text-[#5F5A4F]">{evento.organizer}</p>
        )}
        <p className="mt-1 text-[13px] text-[#8A8375]">{localEvento(evento)}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {temLink && (
            <a
              href={evento.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1C1B18] px-4 text-[13px] font-bold text-[#FAF8F3] transition-colors hover:bg-[#3A3830] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
            >
              Mais informações
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E6E0D2] bg-white px-4 text-[13px] font-bold text-[#1C1B18] transition-colors hover:bg-[#F4F1E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                Adicionar à agenda
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem asChild>
                <a href={linkGoogleAgenda(evento)} target="_blank" rel="noopener noreferrer">
                  Google Agenda
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => baixarIcs(evento)}>Baixar .ics</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  )
}

// Variante compacta para o card do Hub (só data + título).
export function EventoLinhaHub({ evento }: { evento: EventoAgenda }) {
  const { dia, mes } = diaMesAbreviado(evento.start_date)
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span
        className="flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-[8px] bg-[#FFF4D6] text-[#1C1B18]"
        aria-hidden="true"
      >
        <span className="text-[13px] font-bold leading-none">{dia}</span>
        <span className="text-[8px] font-bold uppercase leading-none">{mes}</span>
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#1C1B18]">
        {evento.title}
      </span>
    </li>
  )
}

// Botão "Sugerir um evento": logado vai para /plataforma/agenda-sst/sugerir;
// sem login, para o login com redirect de volta (preservando UTMs).
export function BotaoSugerir({ logado }: { logado: boolean }) {
  return (
    <Link
      to={
        logado
          ? '/plataforma/agenda-sst/sugerir'
          : '/login?redirect=%2Fplataforma%2Fagenda-sst%2Fsugerir'
      }
      className="inline-flex h-11 items-center rounded-full bg-[#1F3A2E] px-6 text-sm font-bold text-[#F4F1E8] transition-colors hover:bg-[#2A4D3D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
    >
      Sugerir um evento
    </Link>
  )
}
