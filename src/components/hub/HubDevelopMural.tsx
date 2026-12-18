// Linha final do Hub v2 em 2 colunas (empilha no celular): à esquerda a
// seção "Desenvolver" (cards horizontais compactos — Mentorias com selo de
// desconto, Minhas mentorias e, para mentor/admin, "Agenda do mentor" com
// borda tracejada e ícone verde-escuro); à direita o "Mural" (opção B
// aprovada): card branco 20px/padding 24px com o item mais recente em
// DESTAQUE (bloco degradê amarelo) e os demais em lista com linha fina,
// ícone pastel por tipo e tempo relativo da data real. "Ver tudo" abre a
// lista completa num modal. Sem itens, o Mural some (o pai não renderiza).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Film, Newspaper, Radio, Users, type LucideIcon } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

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

// ---------- Mural (opção B) ----------

export type HubMuralTipo = 'revista' | 'curso' | 'documentario' | 'mentoria' | 'aula-ao-vivo'

export interface HubMuralItem {
  key: string
  tipo: HubMuralTipo
  titulo: string
  /** Data real do item em ISO (created / scheduled_at). */
  data: string
  href: string
  /** Capa (apenas revista) — miniatura 46x62 no destaque. */
  capaUrl?: string
}

const TIPO_META: Record<
  HubMuralTipo,
  { rotulo: string; cor: string; pastel: string; icon: LucideIcon }
> = {
  revista: { rotulo: 'NOVA EDIÇÃO', cor: '#8A6A10', pastel: '#FFF4D6', icon: Newspaper },
  curso: { rotulo: 'CURSO', cor: '#2E6B4F', pastel: '#E3F1E8', icon: BookOpen },
  documentario: { rotulo: 'DOCUMENTÁRIO', cor: '#A2543F', pastel: '#F6E6E1', icon: Film },
  mentoria: { rotulo: 'MENTORIA', cor: '#8A6A10', pastel: '#FFF4D6', icon: Users },
  'aula-ao-vivo': { rotulo: 'AULA AO VIVO', cor: '#31508A', pastel: '#E8EEF6', icon: Radio },
}

// Tempo relativo a partir da data real do item ("hoje", "há 5 dias", …).
function tempoRelativo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return 'hoje'
  const dias = Math.floor(ms / 86_400_000)
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'há 1 dia'
  if (dias < 30) return `há ${dias} dias`
  const meses = Math.floor(dias / 30)
  if (meses === 1) return 'há 1 mês'
  if (meses < 12) return `há ${meses} meses`
  const anos = Math.floor(dias / 365)
  return anos === 1 ? 'há 1 ano' : `há ${anos} anos`
}

function IconeTipo({ tipo }: { tipo: HubMuralTipo }) {
  const meta = TIPO_META[tipo]
  const Icon = meta.icon
  return (
    <span
      className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px]"
      style={{ backgroundColor: meta.pastel, color: meta.cor }}
      aria-hidden="true"
    >
      <Icon className="h-[18px] w-[18px] stroke-[1.75]" />
    </span>
  )
}

function EtiquetaTipo({ tipo, escuro }: { tipo: HubMuralTipo; escuro?: boolean }) {
  const meta = TIPO_META[tipo]
  return (
    <span
      className={
        escuro
          ? 'inline-flex items-center rounded-full bg-[#1C1B18] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#FBBF2D]'
          : 'text-[11px] font-bold uppercase tracking-[0.08em]'
      }
      style={escuro ? undefined : { color: meta.cor }}
    >
      {meta.rotulo}
    </span>
  )
}

// Item mais recente em DESTAQUE: bloco degradê amarelo, capa (revista) ou
// ícone, etiqueta escura do tipo, título 15px negrito e tempo relativo.
function ItemDestaque({ item }: { item: HubMuralItem }) {
  return (
    <Link
      to={item.href}
      className="group flex items-center gap-3.5 rounded-[14px] bg-[linear-gradient(120deg,#FFF6DC,#FDEBB5)] p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
      aria-label={`${item.titulo} — ${tempoRelativo(item.data)}`}
    >
      {item.capaUrl ? (
        <img
          src={item.capaUrl}
          alt=""
          width={46}
          height={62}
          className="h-[62px] w-[46px] shrink-0 rounded-[4px] object-cover shadow-[0_6px_14px_rgba(28,27,24,0.18)]"
        />
      ) : (
        <IconeTipo tipo={item.tipo} />
      )}
      <span className="min-w-0 flex-1">
        <EtiquetaTipo tipo={item.tipo} escuro />
        <span className="mt-1 block truncate text-[15px] font-bold leading-tight text-[#1C1B18] group-hover:underline">
          {item.titulo}
        </span>
        <span className="mt-0.5 block text-xs text-[#5C574C]">{tempoRelativo(item.data)}</span>
      </span>
      <span
        aria-hidden="true"
        className="shrink-0 text-[#8A6A10] transition-transform group-hover:translate-x-0.5"
      >
        →
      </span>
    </Link>
  )
}

// Demais itens: lista com linha fina entre eles — ícone pastel por tipo,
// etiqueta do tipo, título 14px semibold e tempo relativo à direita.
function LinhaLista({ item, ultima }: { item: HubMuralItem; ultima?: boolean }) {
  return (
    <li className={ultima ? undefined : 'border-b border-[#EEE9DC]'}>
      <Link
        to={item.href}
        className="group flex items-center gap-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
        aria-label={`${item.titulo} — ${tempoRelativo(item.data)}`}
      >
        <IconeTipo tipo={item.tipo} />
        <span className="min-w-0 flex-1">
          <EtiquetaTipo tipo={item.tipo} />
          <span className="mt-0.5 block truncate text-[14px] font-semibold leading-snug text-[#1C1B18] group-hover:underline">
            {item.titulo}
          </span>
        </span>
        <span className="shrink-0 text-xs text-[#8A8375]">{tempoRelativo(item.data)}</span>
      </Link>
    </li>
  )
}

function ListaMural({ itens }: { itens: HubMuralItem[] }) {
  if (itens.length === 0) return null
  return (
    <ul className="mt-1">
      {itens.map((item, i) => (
        <LinhaLista key={item.key} item={item} ultima={i === itens.length - 1} />
      ))}
    </ul>
  )
}

export function HubMural({ itens }: { itens: HubMuralItem[] }) {
  const [verTudo, setVerTudo] = useState(false)
  if (itens.length === 0) return null
  const [destaque, ...resto] = itens
  return (
    <section
      aria-label="Mural de novidades"
      className="rounded-[20px] bg-white p-6 shadow-[0_18px_40px_rgba(28,27,24,0.07)]"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A6A10]">
            Novidades
          </p>
          <h2
            className="mt-1 text-[26px] font-bold leading-none text-[#1C1B18]"
            style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
          >
            Mural
          </h2>
        </div>
        <Dialog open={verTudo} onOpenChange={setVerTudo}>
          <DialogTrigger asChild>
            <button
              type="button"
              className="shrink-0 rounded text-sm font-semibold text-[#1F3A2E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
            >
              Ver tudo <span aria-hidden="true">→</span>
            </button>
          </DialogTrigger>
          <DialogContent className="max-h-[80dvh] max-w-lg overflow-y-auto rounded-[20px] bg-white p-6 sm:rounded-[20px]">
            <DialogHeader>
              <DialogTitle
                className="text-[24px] font-bold text-[#1C1B18]"
                style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
              >
                Mural
              </DialogTitle>
              <DialogDescription className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A6A10]">
                Novidades
              </DialogDescription>
            </DialogHeader>
            <ListaMural itens={itens} />
          </DialogContent>
        </Dialog>
      </div>

      <div className="mt-4">
        <ItemDestaque item={destaque} />
      </div>
      <ListaMural itens={resto} />
    </section>
  )
}
