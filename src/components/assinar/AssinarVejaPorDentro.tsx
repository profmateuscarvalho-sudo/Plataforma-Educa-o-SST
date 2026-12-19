// Seção "Veja por dentro" da página /assinar: mockup do Hub novo — um
// notebook com o topo verde (degradê + Mural) e um celular na frente com a
// versão mobile. Os dados são 100% FICTÍCIOS: usuária de exemplo "Ana",
// plano Prata, sem datas de vencimento e sem foto de perfil (fallback com a
// inicial). O mockup usa os próprios componentes do Hub (HubHeader,
// HubStudyGrid, HubMural) com props falsas e fica `inert` — nada dele é
// clicável, focável ou enviável (a página de venda não navega).
import { useMemo } from 'react'
import { BookMarked, BookOpen, CalendarDays, Film, Newspaper, Radio } from 'lucide-react'

import { HubHeader } from '@/components/hub/HubHeader'
import { HubStudyGrid, type HubStudyItem } from '@/components/hub/HubStudyGrid'
import { HubMural, type HubMuralItem } from '@/components/hub/HubDevelopMural'
import { HUB_TEMAS } from '@/components/hub/hub-themes'
import logoE from '@/assets/logo-e-13cee.png'

const tema = HUB_TEMAS.verde

const ANTON = {
  fontFamily: "'Anton', Impact, sans-serif",
  fontWeight: 400,
  fontSynthesis: 'none',
  letterSpacing: '0.015em',
} as const

// Links de exemplo com destino "#" — o mockup é inert e nunca navega.
const ESTUDAR: HubStudyItem[] = [
  { title: 'Cursos', status: 'Formação completa em SST', icon: BookOpen, href: '#' },
  { title: 'Simulados', status: 'Teste seus conhecimentos', icon: Film, href: '#' },
  { title: 'Caderno Virtual', status: 'Mapas e notas', icon: BookMarked, href: '#' },
  { title: 'Revistas', status: '36 edições', icon: Newspaper, href: '#' },
  { title: 'Documentários', status: 'Produções audiovisuais', icon: Radio, href: '#' },
  { title: 'Aulas ao Vivo', status: 'Transmissões e gravações', icon: CalendarDays, href: '#' },
]

const MURAL: HubMuralItem[] = [
  {
    key: 'revista',
    tipo: 'revista',
    titulo: 'Edição nº 37 — Gestão de riscos no campo',
    data: new Date().toISOString(),
    href: '#',
  },
  {
    key: 'curso',
    tipo: 'curso',
    titulo: 'Curso: NR-35 na prática',
    data: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    href: '#',
  },
  {
    key: 'mentoria',
    tipo: 'mentoria',
    titulo: 'Mentoria: carreira em SST',
    data: new Date(Date.now() - 6 * 86_400_000).toISOString(),
    href: '#',
  },
]

/** Saudação fixa "Boa tarde, Ana." — MESMO visual do HubGreeting, mas
 * determinística (mockup de venda não pode variar com o horário). */
function SaudacaoExemplo() {
  const dataExtenso = useMemo(
    () =>
      new Date()
        .toLocaleDateString('pt-BR', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
        .toUpperCase(),
    [],
  )
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.14em]" style={{ color: tema.data }}>
        {dataExtenso}
      </p>
      <h3
        className="mt-3 text-[34px] font-bold leading-[1.08] tracking-tight sm:text-[42px]"
        style={{ fontFamily: "'Playfair Display', Georgia, serif", color: tema.titulo }}
      >
        Boa tarde, Ana.
      </h3>
      <ul className="mt-5 flex flex-wrap gap-2.5" aria-label="Resumo do plano de exemplo">
        <li
          className="inline-flex items-baseline gap-1.5 rounded-full border px-3.5 py-1.5 text-xs"
          style={{ borderColor: tema.vidroBorda, background: tema.vidroFundo }}
        >
          <span className="text-sm font-bold leading-none" style={{ color: tema.titulo }}>
            Prata
          </span>
          <span className="leading-none" style={{ color: tema.texto }}>
            seu plano
          </span>
        </li>
        <li
          className="inline-flex items-baseline gap-1.5 rounded-full border px-3.5 py-1.5 text-xs"
          style={{ borderColor: tema.vidroBorda, background: tema.vidroFundo }}
        >
          <span className="text-sm font-bold leading-none" style={{ color: tema.titulo }}>
            36
          </span>
          <span className="leading-none" style={{ color: tema.texto }}>
            edições no acervo
          </span>
        </li>
      </ul>
    </div>
  )
}

/** Notebook com o topo do Hub e o celular na frente — a imagem da seção. */
function MockupHub() {
  return (
    <div className="relative mx-auto w-full max-w-[640px] select-none">
      {/* Notebook */}
      <div className="overflow-hidden rounded-[18px] border-[10px] border-b-0 border-[#1C1B18] bg-[#F6F3EC] shadow-[0_30px_70px_rgba(14,26,51,0.22)]">
        <div inert aria-hidden="true" className="pointer-events-none">
          {/* Faixa do topo do Hub (verde) com dados fictícios */}
          <div style={{ background: tema.background }} className="px-5 pb-7 pt-5 sm:px-7 sm:pb-9">
            <HubHeader
              nome="Ana"
              tierLabel="Plano Prata"
              tema={tema}
              temaId="verde"
              onSelectTema={() => {}}
              onSignOut={() => {}}
            />
            <div className="mt-8">
              <SaudacaoExemplo />
            </div>
          </div>

          {/* Corpo do Hub: grid Estudar + Mural */}
          <div className="bg-[#F6F3EC] px-4 py-6 sm:px-7">
            <HubStudyGrid itens={ESTUDAR} />
            <div className="mt-6">
              <HubMural itens={MURAL} />
            </div>
          </div>
        </div>
      </div>
      {/* Base do notebook (barra inferior) */}
      <div
        aria-hidden="true"
        className="mx-auto h-3 w-[104%] max-w-none -translate-x-[2%] rounded-b-[10px] bg-[#1C1B18]/90"
      />

      {/* Celular na frente (canto inferior direito), com a versão mobile */}
      <div
        aria-hidden="true"
        className="absolute -bottom-2 right-0 w-[130px] overflow-hidden rounded-[22px] border-[6px] border-[#1C1B18] bg-[#F6F3EC] shadow-[0_18px_50px_rgba(14,26,51,0.30)] sm:right-4 sm:w-[150px]"
      >
        <div style={{ background: tema.background }} className="px-2.5 pb-5 pt-3">
          <div className="flex items-center gap-1.5">
            <img src={logoE} alt="" width={20} height={20} className="h-5 w-5" />
            <span
              className="text-[9px] leading-none"
              style={{ fontFamily: "'Anton', 'Arial Narrow', sans-serif" }}
            >
              <span style={{ color: tema.logoPrimario }}>EDUCAÇÃO</span>
              <span aria-hidden="true" className="inline-block w-[0.16em]" />
              <span style={{ color: tema.logoSecundario }}>SST+</span>
            </span>
            <span
              className="ml-auto inline-block h-4 w-4 rounded-full border"
              style={{ borderColor: tema.vidroBorda, background: '#FDBE2D' }}
            />
          </div>
          <p
            className="mt-3 text-[13px] font-bold leading-[1.1]"
            style={{ fontFamily: "'Playfair Display', Georgia, serif", color: tema.titulo }}
          >
            Boa tarde, Ana.
          </p>
          <p className="mt-1 text-[7px] font-semibold" style={{ color: tema.texto }}>
            Plano Prata · 36 edições no acervo
          </p>
          <div className="mt-2.5 space-y-1">
            <div className="h-3 rounded-full" style={{ background: tema.vidroFundo }} />
            <div className="h-3 w-2/3 rounded-full" style={{ background: tema.vidroFundo }} />
          </div>
        </div>
        <div className="space-y-1.5 px-2 py-2">
          <div className="h-4 rounded-[6px] border border-[#E6E0D2] bg-white" />
          <div className="h-4 rounded-[6px] border border-[#E6E0D2] bg-white" />
          <div className="h-4 w-3/4 rounded-[6px] bg-[#E3F1E8]" />
        </div>
      </div>
    </div>
  )
}

export function AssinarVejaPorDentro() {
  return (
    <section aria-labelledby="assinar-veja-por-dentro" className="bg-[#FAF8F3] px-6 py-14 md:py-20">
      <div className="mx-auto max-w-[1100px]">
        <h2
          id="assinar-veja-por-dentro"
          className="text-center text-3xl uppercase text-[#0E1A33] md:text-4xl"
          style={ANTON}
        >
          Veja por dentro
        </h2>
        <p className="mx-auto mt-4 max-w-[620px] text-center text-base leading-relaxed text-[#0E1A33]/80 md:text-lg">
          Seu Hub de estudos: revista, cursos, aulas ao vivo e simulados num só lugar.
        </p>
        <div className="mt-12">
          <MockupHub />
        </div>
      </div>
    </section>
  )
}
