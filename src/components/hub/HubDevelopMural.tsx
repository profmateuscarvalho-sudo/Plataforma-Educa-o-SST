// Linha final do Hub v2 em 2 colunas (empilha no celular): à esquerda a
// seção "Desenvolver" (cards horizontais compactos — Mentorias com selo de
// desconto, Minhas mentorias e, para mentor/admin, "Agenda do mentor" com
// borda tracejada e ícone verde-escuro); à direita o "Mural" num card branco
// com itens linkados (bolinha colorida + texto). O Mural some quando não há
// itens (o pai renderiza condicionalmente).
import { Link } from 'react-router-dom'
import { type LucideIcon } from 'lucide-react'
import { type MuralItem } from '@/components/hub/useHubData'

export interface HubDevItem {
  title: string
  status: string
  icon: LucideIcon
  href?: string
  onOpen?: () => void
  badge?: string
  /** Borda tracejada + ícone verde-escuro ("Agenda do mentor"). */
  tracejado?: boolean
}

// "Mentorias" e "Minhas mentorias" usam o mesmo estilo; "Agenda do mentor"
// (tracejado) troca o contorno e o quadradinho do ícone.
function CorpoItem({ item, indice }: { item: HubDevItem; indice: number }) {
  const Icon = item.icon
  const pastel = indice % 2 === 0 ? 'bg-[#E3F1E8]' : 'bg-[#FFF4D6]'
  const classeIcone = item.tracejado ? 'bg-[#1F3A2E] text-[#F4F1E8]' : pastel + ' text-[#1C1B18]'
  return (
    <>
      <span
        className={
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full ' + classeIcone
        }
      >
        <Icon className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[15px] font-bold leading-tight text-[#1C1B18]">
            {item.title}
          </span>
          {item.badge && (
            <span className="inline-flex items-center rounded-full bg-[#FDBE2D] px-2 py-0.5 text-[11px] font-bold text-[#1C1B18]">
              {item.badge}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] leading-snug text-[#5C574C]">
          {item.status}
        </span>
      </span>
    </>
  )
}

function LinhaDesenvolver({ item, indice }: { item: HubDevItem; indice: number }) {
  const classeBase =
    'group relative flex w-full items-center gap-3 rounded-[14px] px-4 py-3 text-left ' +
    'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(28,27,24,0.08)] ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] cursor-pointer '
  const classe =
    classeBase +
    (item.tracejado
      ? 'border-2 border-dashed border-[#C9C2AF] bg-white'
      : 'border border-[#E6E0D2] bg-white')
  if (item.onOpen) {
    return (
      <button type="button" onClick={item.onOpen} className={classe}>
        <CorpoItem item={item} indice={indice} />
      </button>
    )
  }
  return (
    <Link to={item.href!} aria-label={item.title} className={classe}>
      <CorpoItem item={item} indice={indice} />
    </Link>
  )
}

export function HubDevLinha({ item, indice }: { item: HubDevItem; indice: number }) {
  return <LinhaDesenvolver item={item} indice={indice} />
}

export function HubMural({ itens }: { itens: MuralItem[] }) {
  if (itens.length === 0) return null
  return (
    <section
      aria-label="Mural"
      className="rounded-[14px] border border-[#E6E0D2] bg-white p-5 shadow-[0_8px_24px_rgba(28,27,24,0.06)]"
    >
      <h2 className="font-serif text-[22px] font-bold text-[#1C1B18]">Mural</h2>
      <div className="mt-1.5 h-px w-full bg-[#E6E0D2]" aria-hidden="true" />
      <ul className="mt-3 space-y-3">
        {itens.map((item) => (
          <li key={item.key}>
            <Link
              to={item.href}
              className="group flex items-start gap-2.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
            >
              <span
                className={'mt-1.5 h-2 w-2 shrink-0 rounded-full ' + item.cor}
                aria-hidden="true"
              />
              <span className="text-sm leading-snug text-[#1C1B18] group-hover:underline">
                <span className="font-semibold">{item.rotulo}</span> {item.texto}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
