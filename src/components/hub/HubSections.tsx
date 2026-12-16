// Seções do Hub abaixo dos destaques: "Estudar" com 6 cards e "Desenvolver"
// com Mentorias/Minhas mentorias — substituem a grade temporária "Sua
// plataforma". Títulos em Playfair (font-serif) com linha fina, cards brancos
// com borda #E6E0D2. "Meu Perfil" NÃO está aqui (foi para o menu do avatar no
// HubHeader); "Agenda do mentor" é renderizado à parte (caixa tracejada
// "Suas áreas") e "Meus artigos"/Eventos vêm em etapas seguintes.
import { Link } from 'react-router-dom'
import {
  BookMarked,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Film,
  Lock,
  Newspaper,
  Radio,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface HubSectionCard {
  title: string
  status: string
  icon: LucideIcon
  /** Rota (Link) ou ação (button); `onOpen` tem precedência sobre `href`. */
  href?: string
  onOpen?: () => void
  bloqueado?: boolean
  badge?: string
}

export interface HubSection {
  titulo: string
  overline: string
  cards: HubSectionCard[]
}

const CLASSE_CARD =
  'group relative flex h-full w-full flex-col rounded-[20px] border border-[#E6E0D2] bg-white p-5 text-left ' +
  'transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(28,27,24,0.08)] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] ' +
  'cursor-pointer'

function CardCorpo({ card }: { card: HubSectionCard }) {
  const Icon = card.icon
  return (
    <>
      <div className="flex items-start justify-between">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F4F1E8] text-[#1C1B18] transition-colors group-hover:bg-[#FDBE2D]/25">
          <Icon className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
        </span>
        {card.bloqueado ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F1E8] px-2.5 py-1 text-[11px] font-semibold text-[#5F5A4F]">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Bloqueado
          </span>
        ) : card.badge ? (
          <span className="inline-flex items-center rounded-full bg-[#FDBE2D] px-2.5 py-1 text-[11px] font-bold text-[#1C1B18]">
            {card.badge}
          </span>
        ) : null}
      </div>
      <h3 className="mt-4 font-sans text-base font-semibold tracking-tight text-[#1C1B18]">
        {card.title}
      </h3>
      <p className="mt-0.5 text-sm leading-snug text-[#5F5A4F] line-clamp-1">{card.status}</p>
    </>
  )
}

function CardSecao({ card }: { card: HubSectionCard }) {
  if (card.onOpen) {
    return (
      <button type="button" onClick={card.onOpen} className={CLASSE_CARD}>
        <CardCorpo card={card} />
      </button>
    )
  }
  return (
    <Link
      to={card.href!}
      aria-label={card.bloqueado ? `${card.title} (bloqueado no seu plano)` : card.title}
      className={CLASSE_CARD}
    >
      <CardCorpo card={card} />
    </Link>
  )
}

function SecaoTitulo({ titulo, overline }: { titulo: string; overline: string }) {
  return (
    <div className="mb-5">
      <span className="label-overline mb-1 block">{overline}</span>
      <h2 className="font-serif text-2xl font-bold text-[#1C1B18]">{titulo}</h2>
      <div className="mt-2 h-px w-full bg-[#E6E0D2]" aria-hidden="true" />
    </div>
  )
}

export function HubSections({ secoes }: { secoes: HubSection[] }) {
  return (
    <div className="space-y-10">
      {secoes.map((secao) => (
        <section key={secao.titulo} aria-label={secao.titulo}>
          <SecaoTitulo titulo={secao.titulo} overline={secao.overline} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {secao.cards.map((card) => (
              <CardSecao key={card.title} card={card} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export { BookMarked, BookOpen, CalendarDays, ClipboardList, Film, Newspaper, Radio, Users }
