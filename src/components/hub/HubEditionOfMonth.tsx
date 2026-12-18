// Card "Edição do mês" do topo do Hub (v2, com tema): vidro translúcido
// (cor do tema), capa REAL da edição mais recente grande (250x334, leve
// rotação e sombra), etiqueta "EDIÇÃO DO MÊS", título em Playfair Display,
// mês/ano e dois botões — "Ler agora →" (amarelo) e "Todas as edições"
// (contorno do tema). Ambos levam à página de revistas já existente; a
// leitura passa pelo hook central useMagazineReadLink, como nas demais telas.
import { Link } from 'react-router-dom'
import { Newspaper } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { extractMagazineIssueNumber, formatMagazineMonthYear } from '@/lib/magazine-utils'
import type { Magazine } from '@/types'
import { bordaCardEdicao, fundoCardEdicao, type HubTheme } from '@/components/hub/hub-themes'

interface HubEditionOfMonthProps {
  revista: Magazine | null
  tema: HubTheme
}

export function HubEditionOfMonth({ revista, tema }: HubEditionOfMonthProps) {
  if (!revista) return null
  const capa = revista.thumbnail ? pb.files.getUrl(revista, revista.thumbnail) : undefined
  const numero = extractMagazineIssueNumber(revista.title, '')

  return (
    <section
      aria-label="Edição do mês"
      className="flex h-full flex-col justify-center rounded-[24px] border p-6 backdrop-blur-[6px] transition-colors duration-300 sm:p-8"
      style={{
        background: fundoCardEdicao(tema),
        borderColor: bordaCardEdicao(tema),
        color: tema.texto,
      }}
    >
      <div className="flex items-center gap-6 sm:gap-8">
        <div className="shrink-0">
          {/* Mobile: 125x167 SEM rotação (decisão v2 aprovada); desktop: 250x334 com -3° */}
          <div
            className="h-[167px] w-[125px] overflow-hidden rounded-[6px] bg-[rgba(245,241,232,0.1)] sm:h-[334px] sm:w-[250px] sm:rotate-[-3deg]"
            style={{ boxShadow: tema.capaSombra }}
          >
            {capa ? (
              <img
                src={capa}
                alt={`Capa da ${revista.title}`}
                width={250}
                height={334}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Newspaper
                  className="h-10 w-10 opacity-70"
                  style={{ color: tema.texto }}
                  aria-hidden="true"
                />
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p
            className="text-[11px] font-bold uppercase tracking-[0.14em] transition-colors duration-300"
            style={{ color: tema.etiqueta }}
          >
            • Edição do mês{numero ? ` · Nº ${numero}` : ''}
          </p>
          <h2
            className="mt-2.5 text-[22px] font-bold leading-[1.15] transition-colors duration-300 sm:text-[28px] md:text-[34px]"
            style={{ fontFamily: "'Playfair Display', Georgia, serif", color: tema.titulo }}
          >
            {revista.title}
          </h2>
          {formatMagazineMonthYear(revista) && (
            <p
              className="mt-2 text-sm transition-colors duration-300"
              style={{ color: tema.textoSuave }}
            >
              {formatMagazineMonthYear(revista)}
            </p>
          )}

          <div className="mt-5 flex flex-col items-start gap-2.5">
            <Link
              to="/revistas"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#FBBF2D] px-5 text-sm font-bold text-[#1C1B18] transition-colors hover:bg-[#F0AF17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
              style={{ ['--tw-ring-offset-color' as any]: tema.anel }}
            >
              Ler agora <span aria-hidden="true">→</span>
            </Link>
            <Link
              to="/revistas"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border bg-transparent px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              style={{
                borderColor: tema.outlineBorda,
                color: tema.outlineTexto,
                ['--tw-ring-color' as any]: tema.anel,
                ['--tw-ring-offset-color' as any]: 'transparent',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = tema.hoverFundo)}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              Todas as edições
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
