// Seção "Veja por dentro" da /assinar: mockup do Hub com conteúdo REAL do
// banco (useDadosMockup), renderizado pelos COMPONENTES REAIS do Hub
// (ConteudoHubDesktop) numa largura de projeto de 1280px e reduzido via
// transform: scale para dentro de uma moldura de NOTEBOOK DEITADO (~16:10,
// máx. 900px) — a seção cabe em uma tela no desktop.
//
// No CELULAR a página inteira vira um mockup só: o celular em primeiro plano
// mostrando o Hub MOBILE de verdade (topo verde com degradê + "Boa tarde,
// Ana." + 3 cards de atalho), altura máx. ~560px, centralizado, sem rolagem
// interna e sem a moldura do notebook.
//
// Ilustração: pointer-events: none + aria-hidden + inert (nada clicável) —
// confirmado no wrapper desta seção e nos filhos.
import { useEffect, useState } from 'react'
import { LARGURA_HUB_DESKTOP, ConteudoHubDesktop } from '@/components/assinar/ConteudoHubDesktop'
import { useScaleFit } from '@/components/assinar/use-scale-fit'
import { useDadosMockup } from '@/components/assinar/use-dados-mockup'
import { HubGreeting } from '@/components/hub/HubGreeting'
import { HUB_TEMAS } from '@/components/hub/hub-themes'
import { BookOpen, ClipboardList, Newspaper } from 'lucide-react'

// Largura de projeto do Hub mobile dentro do celular: 390px (iPhone 14/15).
const LARGURA_HUB_MOBILE = 390
// Altura de projeto do painel do celular (proporção ~19.5:9).
const ALTURA_HUB_MOBILE = 700

const tema = HUB_TEMAS.verde

// ---------------------------------------------------------------------------
// Conteúdo MOBILE do Hub dentro do celular — MESMOS componentes reais do Hub
// (HubGreeting) e MESMOS cards de atalho (Estudar), numa coluna de 390px.
// ---------------------------------------------------------------------------
function ConteudoHubMobile({ dados }: { dados: ReturnType<typeof useDadosMockup> }) {
  const cards = [
    { title: 'Cursos', status: 'Formação completa em SST', icon: BookOpen },
    {
      title: 'Revistas',
      status:
        dados.totalEdicoes > 0 ? `${dados.totalEdicoes} edições` : 'Acervo científico digital',
      icon: Newspaper,
    },
    { title: 'Simulados', status: 'Teste seus conhecimentos', icon: ClipboardList },
  ]
  return (
    <div style={{ width: LARGURA_HUB_MOBILE }} className="min-h-full bg-[#F6F3EC] text-[#1C1B18]">
      {/* Topo verde com degradê + saudação fixa "Boa tarde, Ana." */}
      <div
        style={{ background: tema.background, color: tema.texto }}
        className="rounded-b-[22px] px-5 pb-6 pt-5"
      >
        <p
          className="text-[10px] font-bold uppercase tracking-[0.14em]"
          style={{ color: tema.data }}
        >
          Educação SST
        </p>
        <HubGreeting nome="Ana" plano="Prata" validade={null} numeros={dados.numeros} tema={tema} />
      </div>
      {/* 3 cards de atalho reais (Estudar) */}
      <div className="space-y-2.5 px-4 pt-4">
        {cards.map((c) => (
          <div
            key={c.title}
            className="flex items-center gap-3 rounded-[14px] border border-[#E6E0D2] bg-white p-3.5"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#F4F1E8] text-[#1F3A2E]">
              <c.icon className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold leading-tight">{c.title}</p>
              <p className="truncate text-[11px] text-[#5F5A4F]">{c.status}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Moldura do notebook deitado (desktop/tablet ≥ md).
// ---------------------------------------------------------------------------
function NotebookFrame() {
  const dados = useDadosMockup()
  const { ref, escala } = useScaleFit(LARGURA_HUB_DESKTOP)

  return (
    <div
      ref={ref}
      className="mx-auto w-full max-w-[900px] overflow-hidden rounded-[18px] bg-white shadow-[0_30px_80px_rgba(28,27,24,0.18)]"
      style={{ aspectRatio: '16 / 10' }}
    >
      {escala > 0 && (
        <div
          style={{
            width: LARGURA_HUB_DESKTOP,
            height: LARGURA_HUB_DESKTOP * (10 / 16),
            transform: `scale(${escala})`,
            transformOrigin: 'top left',
          }}
        >
          <ConteudoHubDesktop dados={dados} mural={dados.mural} />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Celular em primeiro plano (mobile < md): Hub mobile de verdade, altura máx.
// ~560px, centralizado, sem rolagem interna.
// ---------------------------------------------------------------------------
function CelularFrame() {
  const dados = useDadosMockup()
  const { ref, escala } = useScaleFit(LARGURA_HUB_MOBILE)
  // Em telas baixas (ex. iPhone SE, 667px), a moldura (560px + paddings)
  // deixaria a página mais alta que a viewport. Reduzimos o painel de projeto
  // (390x700) para o mínimo entre a largura disponível e o teto de 560px —
  // o scale (um fator só) comprime largura e altura juntas.
  const [tetoAltura, setTetoAltura] = useState(560)
  useEffect(() => {
    const medir = () => setTetoAltura(Math.min(560, Math.max(420, window.innerHeight * 0.72)))
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [])
  // O painel do celular tem tetoAltura de altura útil; o conteúdo interno é
  // projetado em ALTURA_HUB_MOBILE e reduzido pelo MESMO fator da largura, então
  // a altura visível é ALTURA_HUB_MOBILE * escala. Para caber, limitamos a
  // escala a tetoAltura/ALTURA.
  const escalaCelu = Math.min(escala, tetoAltura / ALTURA_HUB_MOBILE)
  // Largura VISÍVEL da tela = largura de projeto × escala limitada — o aro do
  // celular se ajusta a ela (evita moldura mais larga que a tela renderizada).
  const larguraVisivel = LARGURA_HUB_MOBILE * escalaCelu

  return (
    <div
      className="mx-auto w-full max-w-[390px] px-6"
      style={{ pointerEvents: 'none' }}
      aria-hidden="true"
      inert={true}
    >
      {/* Aro do celular */}
      <div
        className="rounded-[34px] border-[10px] border-[#1C1B18] bg-[#1C1B18] shadow-[0_24px_60px_rgba(28,27,24,0.25)]"
        style={{ width: larguraVisivel + 20 }}
      >
        {/* Tela */}
        <div
          ref={ref}
          className="overflow-hidden rounded-[24px] bg-[#F6F3EC]"
          style={{ width: larguraVisivel, height: ALTURA_HUB_MOBILE * escalaCelu }}
        >
          {escalaCelu > 0 && (
            <div
              style={{
                width: LARGURA_HUB_MOBILE,
                height: ALTURA_HUB_MOBILE,
                transform: `scale(${escalaCelu})`,
                transformOrigin: 'top left',
              }}
            >
              <ConteudoHubMobile dados={dados} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Seção inteira. No desktop: notebook deitado. No celular: só o celular.
// ---------------------------------------------------------------------------
export function AssinarVejaPorDentro() {
  return (
    <section className="bg-[#F6F3EC] py-16 sm:py-24" aria-label="Veja por dentro da plataforma">
      <div className="mx-auto max-w-6xl px-4">
        {/* Título/subtítulo fora do mockup (não são ilustração) */}
        <h2
          className="text-center text-3xl uppercase text-[#0E1A33] md:text-4xl"
          style={{
            fontFamily: "'Anton', Impact, sans-serif",
            fontWeight: 400,
            fontSynthesis: 'none',
            letterSpacing: '0.015em',
          }}
        >
          Veja por dentro
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-base text-[#0E1A33]/75">
          Plataforma completa: cursos, revistas, simulados, documentários, mentorias e mais.
        </p>

        {/* Desktop/tablet: notebook deitado com o Hub desktop reduzido. */}
        <div
          className="mt-10 hidden md:block"
          style={{ pointerEvents: 'none' }}
          aria-hidden="true"
          inert={true}
        >
          <NotebookFrame />
        </div>

        {/* Celular: SÓ o celular-mockup, máx. ~560px, centralizado. */}
        <div className="mt-10 md:hidden">
          <CelularFrame />
        </div>
      </div>
    </section>
  )
}
