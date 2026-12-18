// Card "Edição do mês" do topo escuro do Hub: fundo em gradiente amarelo
// translúcido, capa REAL da edição mais recente grande (250x334, leve rotação
// e sombra), título em Playfair Display branco, mês/ano e dois botões —
// "Ler agora →" (amarelo) e "Todas as edições" (contorno claro). Ambos levam
// à página de revistas já existente; a leitura passa pelo hook central
// useMagazineReadLink (cadeado + compra avulsa), como nas demais telas.
import { Link } from 'react-router-dom'
import { Newspaper } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { extractMagazineIssueNumber, formatMagazineMonthYear } from '@/lib/magazine-utils'
import type { Magazine } from '@/types'

interface HubEditionOfMonthProps {
  revista: Magazine | null
}

export function HubEditionOfMonth({ revista }: HubEditionOfMonthProps) {
  if (!revista) return null
  const capa = revista.thumbnail ? pb.files.getUrl(revista, revista.thumbnail) : undefined
  const numero = extractMagazineIssueNumber(revista.title, '')

  return (
    <section
      aria-label="Edição do mês"
      className="flex h-full flex-col justify-center rounded-[24px] border border-[rgba(251,191,45,0.28)] bg-[linear-gradient(135deg,rgba(251,191,45,0.16),rgba(251,191,45,0.04))] p-6 text-[#F4F1E8] sm:p-8"
    >
      <div className="flex items-center gap-6 sm:gap-8">
        <div className="shrink-0">
          <div
            className="h-[167px] w-[125px] overflow-hidden rounded-[6px] bg-[rgba(245,241,232,0.1)] shadow-[0_15px_30px_rgba(0,0,0,0.35)] sm:h-[334px] sm:w-[250px] sm:rotate-[-3deg] sm:shadow-[0_30px_60px_rgba(0,0,0,0.45)]"
            style={{ transform: 'rotate(-3deg)' }}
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
                <Newspaper className="h-10 w-10 text-[#B9C2BB]/60" aria-hidden="true" />
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FBBF2D]">
            • Edição do mês{numero ? ` · Nº ${numero}` : ''}
          </p>
          <h2
            className="mt-2.5 text-[22px] font-bold leading-[1.15] text-white sm:text-[28px] md:text-[34px]"
            style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
          >
            {revista.title}
          </h2>
          {formatMagazineMonthYear(revista) && (
            <p className="mt-2 text-sm text-[#D5DBD6]">{formatMagazineMonthYear(revista)}</p>
          )}

          <div className="mt-5 flex flex-col items-start gap-2.5">
            <Link
              to="/revistas"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#FBBF2D] px-5 text-sm font-bold text-[#1C1B18] transition-colors hover:bg-[#F0AF17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#13201A]"
            >
              Ler agora <span aria-hidden="true">→</span>
            </Link>
            <Link
              to="/revistas"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[rgba(245,241,232,0.28)] bg-transparent px-5 text-sm font-semibold text-[#F4F1E8] transition-colors hover:bg-[rgba(245,241,232,0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4F1E8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#13201A]"
            >
              Todas as edições
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
