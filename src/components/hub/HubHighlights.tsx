// Dois blocos lado a lado do Hub: (a) card verde-escuro "Continue de onde
// parou" com a próxima aula, barra de progresso amarela e botão para a aula —
// ou "Comece um curso" quando não há curso em andamento; (b) card amarelo
// "Revista do mês · Nº X" com capa, título, mês/ano e botão "Ler agora" que
// navega para o leitor (/plataforma/revista/:id), onde o hook central
// useMagazineReadLink decide o acesso (cadeado + MagazineBuyButton).
import { Link } from 'react-router-dom'
import { BookOpen, BookOpenCheck, ChevronRight, Newspaper, PlayCircle } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { urlArquivo, type CursoEmAndamento } from '@/components/hub/useHubData'
import { extractMagazineIssueNumber, formatMagazineMonthYear } from '@/lib/magazine-utils'
import type { Magazine } from '@/types'

interface HubHighlightsProps {
  emAndamento: CursoEmAndamento | null
  carregandoAula: boolean
  revista: Magazine | null
}

function ProgressoAula({ pct }: { pct: number }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
        <span className="text-[#F4F1E8]/80">Progresso do curso</span>
        <span className="text-[#FDBE2D]">{pct}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progresso do curso"
        className="h-2 w-full overflow-hidden rounded-full bg-white/15"
      >
        <div
          className="h-full rounded-full bg-[#FDBE2D] transition-all duration-500"
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    </div>
  )
}

export function HubHighlights({ emAndamento, carregandoAula, revista }: HubHighlightsProps) {
  const capaRevista = revista?.thumbnail ? pb.files.getUrl(revista, revista.thumbnail) : undefined

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      {/* (a) Continue de onde parou — card verde #1F3A2E */}
      <section
        aria-label="Continue de onde parou"
        className="flex flex-col rounded-[24px] bg-[#1F3A2E] p-6 text-[#F4F1E8] shadow-[0_10px_30px_rgba(31,58,46,0.18)]"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#FDBE2D]" aria-hidden="true" />
          <h2 className="font-serif text-lg font-bold leading-tight">
            {emAndamento ? 'Continue de onde parou' : 'Comece um curso'}
          </h2>
        </div>

        {carregandoAula ? (
          <div className="mt-4 flex-1 animate-pulse space-y-3" aria-hidden="true">
            <div className="h-4 w-3/4 rounded-full bg-white/15" />
            <div className="h-4 w-1/2 rounded-full bg-white/15" />
            <div className="h-2 w-full rounded-full bg-white/15" />
          </div>
        ) : emAndamento ? (
          <>
            <p className="mt-3 text-sm font-semibold leading-snug line-clamp-2">
              {emAndamento.course.title}
            </p>
            {emAndamento.aula && !emAndamento.concluido && (
              <p className="mt-1 text-xs text-[#F4F1E8]/75 line-clamp-1">
                Próxima aula: {emAndamento.aula.title}
                {emAndamento.modulo ? ` · ${emAndamento.modulo.title}` : ''}
              </p>
            )}
            {emAndamento.concluido && (
              <p className="mt-1 text-xs text-[#F4F1E8]/75">Curso 100% concluído — parabéns!</p>
            )}
            <div className="mt-4 flex-1">
              <ProgressoAula pct={emAndamento.pct} />
            </div>
            {emAndamento.aula && (
              <Link
                to={`/plataforma/curso/${emAndamento.course.id}/aula/${emAndamento.aula.id}`}
                className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#FDBE2D] px-5 text-sm font-bold text-[#1C1B18] transition-colors hover:bg-[#F0AF17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBE2D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1F3A2E]"
              >
                {emAndamento.concluido ? (
                  <>
                    <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                    Revisar curso
                  </>
                ) : (
                  <>
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    Continuar aula {emAndamento.aulaIndex} →
                  </>
                )}
              </Link>
            )}
          </>
        ) : (
          <>
            <p className="mt-2 flex-1 text-sm text-[#F4F1E8]/80">
              Sua formação em SST começa aqui — escolha um curso e avance no seu ritmo.
            </p>
            <Link
              to="/plataforma/cursos"
              className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#FDBE2D] px-5 text-sm font-bold text-[#1C1B18] transition-colors hover:bg-[#F0AF17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBE2D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1F3A2E]"
            >
              Ver cursos <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </>
        )}

        {emAndamento && (
          <Link
            to="/plataforma/cursos"
            className="mt-3 inline-flex items-center gap-1 self-start text-xs font-semibold text-[#F4F1E8]/70 underline-offset-4 hover:text-[#FDBE2D] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDBE2D] rounded"
          >
            Ver todos os cursos
          </Link>
        )}
      </section>

      {/* (b) Revista do mês — card amarelo #FDBE2D */}
      {revista && (
        <section
          aria-label="Revista do mês"
          className="flex flex-col rounded-[24px] bg-[#FDBE2D] p-6 text-[#1C1B18] shadow-[0_10px_30px_rgba(253,190,45,0.25)]"
        >
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4" aria-hidden="true" />
            <h2 className="font-serif text-lg font-bold leading-tight">
              Revista do mês · Nº {extractMagazineIssueNumber(revista.title, '') || '—'}
            </h2>
          </div>

          <div className="mt-4 flex flex-1 items-start gap-4">
            <div className="aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-xl border border-[#1C1B18]/10 bg-white/40">
              {capaRevista ? (
                <img
                  src={capaRevista}
                  alt={`Capa da ${revista.title}`}
                  width={96}
                  height={128}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Newspaper className="h-8 w-8 text-[#1C1B18]/50" aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#1C1B18]/60">
                {formatMagazineMonthYear(revista) || 'Edição mais recente'}
              </p>
              <p className="mt-1 font-serif text-base font-bold leading-snug line-clamp-2">
                {revista.title}
              </p>
            </div>
          </div>

          {/* A leitura abre o leitor /plataforma/revista/:id, que decide o acesso
              pelo hook central useMagazineReadLink (cadeado + compra avulsa). */}
          <Link
            to={`/plataforma/revista/${revista.id}`}
            className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#1F3A2E] px-5 text-sm font-bold text-[#F4F1E8] transition-colors hover:bg-[#173025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDBE2D]"
          >
            Ler agora <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  )
}
