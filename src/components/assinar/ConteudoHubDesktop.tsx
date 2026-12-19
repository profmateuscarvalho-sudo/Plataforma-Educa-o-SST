// Conteúdo do mockup "Veja por dentro" — o Hub de VERDADE reduzido. Renderiza
// os COMPONENTES REAIS do Hub (HubHeader, HubGreeting, HubEditionOfMonth,
// HubStudyGrid, HubDevelopMural) com o layout desktop da /plataforma numa
// largura fixa de projeto de 1280px; o pai (MockupHub) aplica o transform:
// scale que reduz tudo para dentro da moldura do notebook. Os dados vêm do
// banco real (useDadosMockup); só a usuária é fictícia ("Ana", plano Prata,
// sem validade). Tudo fica inert + aria-hidden + pointer-events-none (o pai
// garante) — nada é clicável, focável ou navegável.
import { BookMarked, BookOpen, ClipboardList, Film, Newspaper, Radio, Users } from 'lucide-react'

import { HubHeader } from '@/components/hub/HubHeader'
import { HubGreeting } from '@/components/hub/HubGreeting'
import { HubEditionOfMonth } from '@/components/hub/HubEditionOfMonth'
import { HubStudyGrid, type HubStudyItem } from '@/components/hub/HubStudyGrid'
import { HubDevLinha, HubMural, type HubDevItem } from '@/components/hub/HubDevelopMural'
import { HUB_TEMAS } from '@/components/hub/hub-themes'
import type { DadosMockup, MuralItem } from '@/components/assinar/use-dados-mockup'

const tema = HUB_TEMAS.verde

export const LARGURA_HUB_DESKTOP = 1280

// Atalhos "Estudar" — MESMOS textos/destinos da grade real do Hub
// (Dashboard.tsx), com a linha de status dos Simulados/Revistas já resolvida
// com os dados reais (sem dado real volta ao texto genérico).
function itensEstudar(dados: DadosMockup): HubStudyItem[] {
  const statusSimulados = dados.simulado?.title
    ? `Simulado do mês: ${dados.simulado.title}`
    : 'Teste seus conhecimentos'
  const statusRevistas =
    dados.totalEdicoes > 0 ? `${dados.totalEdicoes} edições` : 'Acervo científico digital'
  return [
    { title: 'Cursos', status: 'Formação completa em SST', icon: BookOpen, href: '#' },
    { title: 'Simulados', status: statusSimulados, icon: ClipboardList, href: '#' },
    { title: 'Caderno Virtual', status: 'Mapas e notas', icon: BookMarked, href: '#' },
    { title: 'Revistas', status: statusRevistas, icon: Newspaper, href: '#' },
    { title: 'Documentários', status: 'Produções audiovisuais', icon: Film, href: '#' },
    { title: 'Aulas ao Vivo', status: 'Transmissões e gravações', icon: Radio, href: '#' },
  ]
}

// "Desenvolver" do Hub real, sem o bloco de mentor/admin (Ana é aluna) e sem
// o selo "30% OFF" (que depende do plano logado — mockup não tem sessão).
function itensDesenvolver(): HubDevItem[] {
  return [
    {
      title: 'Mentorias',
      status: 'Sessões com especialistas',
      icon: Users,
      href: '#',
    },
    {
      title: 'Minhas mentorias',
      status: 'Suas sessões reservadas',
      icon: BookMarked,
      href: '#',
    },
  ]
}

export function ConteudoHubDesktop({ dados, mural }: { dados: DadosMockup; mural: MuralItem[] }) {
  return (
    <div
      style={{ width: LARGURA_HUB_DESKTOP }}
      className="min-h-[880px] bg-[#F6F3EC] text-[#1C1B18]"
    >
      {/* Faixa do topo do Hub (verde) — MESMO layout do Dashboard real. */}
      <div className="px-0 pt-0 sm:px-4 sm:pt-4">
        <div
          className="transition-[background] duration-300 ease-in-out"
          style={{ background: tema.background, borderRadius: '22px', color: tema.texto }}
        >
          <div className="mx-auto max-w-[1240px] px-4 pb-7 pt-7 sm:px-8 sm:pb-12">
            <HubHeader
              nome="Ana"
              tierLabel="Plano Prata"
              tema={tema}
              temaId="verde"
              onSelectTema={() => {}}
              onSignOut={() => {}}
            />
            <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.35fr] lg:gap-12">
              <div className="space-y-5">
                {/* Saudação FIXA "Boa tarde, Ana." (determinística, sem foto)
                    + pílulas com os números REAIS do acervo. */}
                <HubGreeting
                  nome="Ana"
                  plano="Prata"
                  validade={null}
                  numeros={dados.numeros}
                  tema={tema}
                />
              </div>
              <HubEditionOfMonth revista={dados.revista} tema={tema} />
            </div>
          </div>
        </div>
      </div>

      {/* Corpo: Estudar + Desenvolver + Mural, como na página real. */}
      <main className="mx-auto max-w-[1240px] px-4 py-8 sm:px-8">
        <div className="space-y-10">
          <HubStudyGrid itens={itensEstudar(dados)} />
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
            <div>
              <div className="mb-4">
                <h2 className="font-serif text-[26px] font-bold text-[#1C1B18]">Desenvolver</h2>
                <div className="mt-1.5 h-px w-full bg-[#E6E0D2]" aria-hidden="true" />
              </div>
              <div className="grid grid-cols-1 gap-[14px] [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
                {itensDesenvolver().map((item, i) => (
                  <HubDevLinha key={item.title} item={item} indice={i} />
                ))}
              </div>
            </div>
            {/* Mural com itens reais; dentro do mockup o "Ver tudo" é um
                botão sem efeito (inert + pointer-events-none do pai). */}
            {mural.length > 0 && <HubMural itens={mural} />}
          </div>
        </div>
      </main>
    </div>
  )
}
