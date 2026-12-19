// Faixa baixa "Continue de onde parou" do Hub: numa linha (empilha no
// celular) — rótulo + curso/próxima aula à esquerda, barra de progresso fina
// no meio e botão verde-escuro à direita. Card branco com borda #E6E0D2
// (padrão da área clara do Hub v2). "Comece um curso" quando não há curso em
// andamento; curso 100% concluído mostra "Revisar curso".
import { Link } from 'react-router-dom'
import { BookOpen, BookOpenCheck, ChevronRight } from 'lucide-react'
import { type CursoEmAndamento } from '@/components/hub/useHubData'

interface HubContinueBannerProps {
  emAndamento: CursoEmAndamento | null
  carregandoAula: boolean
}

const BOTAO_VERDE =
  'inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[12px] bg-[#1F3A2E] px-5 text-sm font-bold text-[#F4F1E8] transition-colors hover:bg-[#2A4D3D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F3A2E] focus-visible:ring-offset-2 focus-visible:ring-offset-white'

export function HubContinueBanner({ emAndamento, carregandoAula }: HubContinueBannerProps) {
  return (
    <section
      aria-label="Continue de onde parou"
      className="flex min-h-[90px] flex-col justify-center rounded-[14px] border border-[#E6E0D2] bg-white px-5 py-4 shadow-[0_8px_24px_rgba(28,27,24,0.06)] sm:flex-row sm:items-center sm:gap-6"
    >
      {carregandoAula ? (
        <div className="flex animate-pulse items-center gap-6" aria-hidden="true">
          <div className="h-10 w-56 rounded-full bg-[#EEE8DA]" />
          <div className="h-2 w-[220px] rounded-full bg-[#EEE8DA]" />
          <div className="h-10 w-40 rounded-full bg-[#EEE8DA]" />
        </div>
      ) : emAndamento ? (
        <>
          {/* Esquerda: rótulo + curso + próxima aula */}
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold uppercase tracking-wide text-[#8A6A10]">
              Continue de onde parou
            </span>
            <p className="mt-0.5 truncate text-[17px] font-bold leading-snug text-[#1C1B18]">
              {emAndamento.course.title}
            </p>
            <p className="mt-0.5 truncate text-sm text-[#5C574C]">
              {emAndamento.concluido ? (
                'Curso 100% concluído — parabéns!'
              ) : (
                <>
                  Próxima: Aula {emAndamento.aulaIndex}
                  {emAndamento.aula ? ` · ${emAndamento.aula.title}` : ''}
                </>
              )}
            </p>
          </div>

          {/* Meio: barra de progresso fina (220px) */}
          <div className="mt-3 shrink-0 sm:mt-0 sm:w-[220px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[#5C574C]">Progresso</span>
              <span className="text-sm font-bold text-[#1C1B18]">{emAndamento.pct}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={emAndamento.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progresso do curso"
              className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#EEE8DA]"
            >
              <div
                className="h-full rounded-full bg-[#1F3A2E] transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, emAndamento.pct))}%` }}
              />
            </div>
          </div>

          {/* Direita: botão para a próxima aula (ou revisar) */}
          {emAndamento.aula && (
            <Link
              to={`/plataforma/curso/${emAndamento.course.id}/aula/${emAndamento.aula.id}`}
              className={BOTAO_VERDE + ' mt-3 shrink-0 sm:mt-0'}
            >
              {emAndamento.concluido ? (
                <>
                  <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                  Revisar curso
                </>
              ) : (
                <>
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  Continuar aula {emAndamento.aulaIndex} →
                </>
              )}
            </Link>
          )}
        </>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold uppercase tracking-wide text-[#8A6A10]">
              Continue de onde parou
            </span>
            <p className="mt-0.5 text-[17px] font-bold leading-snug text-[#1C1B18]">
              Comece um curso
            </p>
            <p className="mt-0.5 text-sm text-[#5C574C]">
              Sua formação em SST começa aqui — escolha um curso e avance no seu ritmo.
            </p>
          </div>
          <Link to={`/plataforma?view=cursos`} className={BOTAO_VERDE + ' mt-3 shrink-0 sm:mt-0'}>
            Ver cursos <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </>
      )}
    </section>
  )
}
