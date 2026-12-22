import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { Mentorship } from '@/types'
import { MentoriaComInteresse } from '@/components/mentorias/MentoriaComInteresse'

interface MentoriasListagemProps {
  mentorships: Mentorship[]
  temDesconto: boolean
  onAbrir: (id: string) => void
}

/** Seção de mentorias da página pública (/mentorias): card de mentoria ATIVA
 *  SEMPRE visível — com horário livre mostra "Ver horários"; sem horário livre
 *  mostra selo "Novas datas em breve" + botão "Tenho interesse nesta mentoria".
 *  O bloco grande "Novas datas em breve" só aparece quando NENHUMA mentoria
 *  ativa tem horário livre. Compartilhável com a área do Hub (próximo passo). */
export function MentoriasListagem({ mentorships, temDesconto, onAbrir }: MentoriasListagemProps) {
  const tituloId = useId()
  const [resolvidos, setResolvidos] = useState(0)
  const [comVagas, setComVagas] = useState(0)
  const onResolved = useCallback((temVaga: boolean) => {
    setResolvidos((r) => r + 1)
    if (temVaga) setComVagas((c) => c + 1)
  }, [])

  const pendentes = mentorships.length - resolvidos
  const tudoResolvido = pendentes <= 0
  const semNenhumaVaga = tudoResolvido && comVagas === 0

  return (
    <section aria-labelledby={tituloId}>
      <h2 id={tituloId} className="sr-only">
        Mentorias
      </h2>

      {pendentes > 0 && (
        <div className="flex justify-center py-10" role="status">
          <div className="w-8 h-8 border-4 border-[#1C1B18]/20 border-t-[#FDBE2D] rounded-full animate-spin motion-reduce:animate-none" />
        </div>
      )}

      {/* Cards SEMPRE montados: cada um consulta a rota pública de horários e se
          resolve sozinho (com botão de horários ou com botão de interesse).
          Condicionar a renderização a comVagas travava a página num spinner
          infinito — sem card montado, nenhuma consulta a /horarios disparava e
          onResolved nunca era chamado (deadlock: estado só mudava com card
          montado, card só aparecia com estado mudado). A rota
          /backend/v1/mentorias/{id}/horarios é pública (sem auth), então
          funciona igual deslogado. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
        {mentorships.map((m) => (
          <MentoriaComInteresse
            key={m.id}
            mentoria={m}
            temDesconto={temDesconto}
            onAbrir={onAbrir}
            onResolved={onResolved}
          />
        ))}
      </div>

      {semNenhumaVaga && (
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
      )}
    </section>
  )
}

export default MentoriasListagem
