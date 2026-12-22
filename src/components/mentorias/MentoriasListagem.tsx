import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { Mentorship } from '@/types'
import { MentoriaComInteresse } from '@/components/mentorias/MentoriaComInteresse'

interface MentoriasListagemProps {
  mentorships: Mentorship[]
  temDesconto: boolean
  onAbrir: (id: string) => void
  /** Oculta o título sr-only quando a tela já traz o próprio h2 (Hub). */
  ocultarTitulo?: boolean
}

/** Seção de mentorias (pública /mentorias E área de mentorias do Hub):
 *  card de mentoria ATIVA SEMPRE visível — com horário livre mostra "Ver
 *  horários"; sem horário livre mostra selo "Novas datas em breve" + botão
 *  "Tenho interesse nesta mentoria" (mesmo fluxo logado/deslogado).
 *  O bloco grande "Novas datas em breve" aparece só quando NÃO existe nenhuma
 *  mentoria ativa (mentorships.length === 0). */
export function MentoriasListagem({
  mentorships,
  temDesconto,
  onAbrir,
  ocultarTitulo = false,
}: MentoriasListagemProps) {
  const tituloId = useId()

  // Sem mentoria ativa no catálogo: bloco grande direto, sem spinner e sem
  // espera por consultas que nunca vão acontecer (não há card montado).
  const semNenhumaMentoria = mentorships.length === 0

  return (
    <section aria-labelledby={ocultarTitulo ? undefined : tituloId}>
      {!ocultarTitulo && (
        <h2 id={tituloId} className="sr-only">
          Mentorias
        </h2>
      )}

      {semNenhumaMentoria ? (
        <div className="max-w-xl mx-auto bg-white rounded-[28px] border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] p-8 sm:p-10 text-center">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#FAF8F3] border border-[#E4DED1] flex items-center justify-center text-[#173F33] mb-5">
            <CalendarClock className="w-7 h-7" aria-hidden="true" />
          </div>
          <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1C1B18] mb-3">
            Novas datas em breve
          </h3>
          <p className="text-sm sm:text-base text-[#5F5A4F] leading-relaxed max-w-md mx-auto">
            As vagas da próxima sessão estão sendo organizadas. Volte em alguns dias para conferir
            os novos horários.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          {mentorships.map((m) => (
            <MentoriaComInteresse
              key={m.id}
              mentoria={m}
              temDesconto={temDesconto}
              onAbrir={onAbrir}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default MentoriasListagem
