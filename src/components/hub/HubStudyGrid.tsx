// Seção "Estudar" do Hub v2: 6 atalhos compactos numa linha (grid auto-fill
// minmax(170px,1fr); quebram no celular). Ícone num quadradinho 36px com fundo
// pastel alternado, nome 15px negrito e uma linha de status 12.5px.
// Links e bloqueios de plano são os mesmos de hoje (dados reais do Hub).
import { Link } from 'react-router-dom'
import { Lock, type LucideIcon } from 'lucide-react'

export interface HubStudyItem {
  title: string
  status: string
  icon: LucideIcon
  /** Rota (Link) ou ação (button); `onOpen` tem precedência sobre `href`. */
  href?: string
  onOpen?: () => void
  bloqueado?: boolean
}

// Fundos pastel alternados dos quadradinhos de ícone (amarelo, verde, azul,
// rosado — recomeça a cada linha de 4 na grade).
const PASTeis = ['bg-[#FFF4D6]', 'bg-[#E3F1E8]', 'bg-[#E8EEF6]', 'bg-[#F6E6E1]']

function ItemEstudo({ item, indice }: { item: HubStudyItem; indice: number }) {
  const Icon = item.icon
  const corpo = (
    <>
      <span
        className={
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[#1C1B18] ' +
          PASTeis[indice % PASTeis.length]
        }
      >
        <Icon className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold leading-tight text-[#1C1B18]">
          {item.title}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-[12.5px] leading-snug text-[#5C574C]">
          {item.bloqueado ? (
            <>
              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">Disponível em outro plano</span>
            </>
          ) : (
            <span className="truncate">{item.status}</span>
          )}
        </span>
      </span>
    </>
  )
  const classe =
    'group flex h-full w-full items-center gap-3 rounded-[14px] border border-[#E6E0D2] bg-white p-3 text-left ' +
    'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(28,27,24,0.08)] ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] cursor-pointer'
  if (item.onOpen) {
    return (
      <button type="button" onClick={item.onOpen} className={classe}>
        {corpo}
      </button>
    )
  }
  return (
    <Link
      to={item.href!}
      aria-label={item.bloqueado ? `${item.title} (bloqueado no seu plano)` : item.title}
      className={classe}
    >
      {corpo}
    </Link>
  )
}

export function HubStudyGrid({ itens }: { itens: HubStudyItem[] }) {
  return (
    <section aria-label="Estudar">
      <div className="mb-4">
        <h2 className="font-serif text-[26px] font-bold text-[#1C1B18]">Estudar</h2>
        <div className="mt-1.5 h-px w-full bg-[#E6E0D2]" aria-hidden="true" />
      </div>
      <div className="grid grid-cols-1 gap-[14px] [grid-template-columns:repeat(auto-fill,minmax(170px,1fr))]">
        {itens.map((item, i) => (
          <ItemEstudo key={item.title} item={item} indice={i} />
        ))}
      </div>
    </section>
  )
}
