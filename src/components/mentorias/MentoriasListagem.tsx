import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Users, ArrowRight, CalendarClock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMentorshipHorarios } from '@/hooks/use-mentorship-horarios'
import { Mentorship } from '@/types'
import { stripHtml } from '@/lib/utils'
import { mentorshipDiscountedPrice } from '@/lib/plan-access'
import { formatBRL } from '@/lib/pricing'
import pb from '@/lib/pocketbase/client'

const safeFileUrl = (record: any, filename?: string): string => {
  if (!filename || !record) return ''
  try {
    return pb.files.getUrl(record, filename)
  } catch {
    return ''
  }
}

/** 1ª linha do tema (descrição) do card — texto curto, sem HTML. */
const temaCurto = (m: Mentorship): string => {
  const texto = stripHtml(m.description || '')
    .replace(/\s+/g, ' ')
    .trim()
  return texto.split(/(?:\.|·|—)\s/)[0] || texto
}

/** "AAAA-MM" do mês seguinte ao informado (ou do atual). */
const mesSeguinte = (mes?: string): string => {
  const base = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : ''
  const agora = new Date(Date.now() + 3 * 3600 * 1000)
  const [ano, num] = base
    ? base.split('-').map(Number)
    : [agora.getUTCFullYear(), agora.getUTCMonth() + 1]
  const prox = new Date(Date.UTC(ano, num, 1))
  return prox.toISOString().slice(0, 7)
}

interface MentoriaCardProps {
  mentoria: Mentorship
  temDesconto: boolean
  onAbrir: (id: string) => void
}

function MentoriaCard({ mentoria, temDesconto, onAbrir }: MentoriaCardProps) {
  const fotoUrl = mentoria.mentor_photo ? safeFileUrl(mentoria, mentoria.mentor_photo) : ''
  const tema = temaCurto(mentoria)

  return (
    <div className="bg-white rounded-[28px] overflow-hidden border border-[#E4DED1] shadow-[0_8px_24px_rgba(28,27,24,0.04)] flex flex-col hover:shadow-lg transition-shadow duration-300">
      <div className="aspect-[4/3] overflow-hidden bg-[#FAF8F3]">
        {fotoUrl ? (
          <img
            src={fotoUrl}
            alt={mentoria.mentor_name}
            width={640}
            height={480}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full bg-[#173F33] flex items-center justify-center text-[#FAF8F3]">
            <Users className="w-12 h-12 text-[#FDBE2D]" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="p-5 sm:p-6 flex flex-col flex-grow">
        <span className="text-xs uppercase tracking-wider text-[#7F7869] font-bold">
          Com {mentoria.mentor_name}
        </span>
        <h3 className="text-xl sm:text-2xl font-serif font-semibold text-[#1C1B18] leading-tight mt-1">
          {mentoria.title}
        </h3>
        {tema && <p className="text-sm text-[#5F5A4F] leading-relaxed line-clamp-1 mt-2">{tema}</p>}

        <div className="mt-auto pt-4 flex items-end justify-between gap-3">
          <div>
            <span className="block text-[11px] uppercase tracking-wider text-[#7F7869] font-bold">
              Investimento
            </span>
            {temDesconto && mentoria.price > 0 ? (
              <>
                <span className="block text-sm text-[#7F7869] line-through">
                  {formatBRL(mentoria.price || 0)}
                </span>
                <span className="block text-lg font-bold text-[#173F33]">
                  {formatBRL(mentorshipDiscountedPrice(mentoria.price || 0))}
                </span>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#173F33]">
                  30% OFF assinantes
                </span>
              </>
            ) : mentoria.price === 0 ? (
              <span className="block text-lg font-bold text-[#1C1B18]">Gratuito</span>
            ) : (
              <>
                <span className="block text-lg font-bold text-[#1C1B18]">
                  {formatBRL(mentoria.price || 0)}
                </span>
                <span className="block text-[11px] font-semibold text-[#7F7869]">
                  30% off assinantes Prata
                </span>
              </>
            )}
          </div>

          <Button
            className="rounded-full font-bold bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none h-11 px-5 shrink-0"
            onClick={() => onAbrir(mentoria.id)}
            aria-label={`Ver horários de ${mentoria.title}`}
          >
            Ver horários
            <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  )
}

type VagaFase = 'carregando' | 'com-vaga' | 'sem-vaga'

interface MentoriaComHorariosProps {
  mentoria: Mentorship
  temDesconto: boolean
  onAbrir: (id: string) => void
  onResolved: (temVaga: boolean) => void
}

/** Só é renderizado quando a mentoria tem horário LIVRE no futuro, pela MESMA
 *  rota pública do calendário de reserva. Consulta o mês corrente e, se não
 *  houver slot, o mês seguinte antes de declarar 'sem-vaga'. Se a rota falhar,
 *  o card é mantido (mostrar é sempre melhor que esconder por erro). */
function MentoriaComHorarios({
  mentoria,
  temDesconto,
  onAbrir,
  onResolved,
}: MentoriaComHorariosProps) {
  const { horarios, loading, error, fetchMes } = useMentorshipHorarios(mentoria.id)
  const [fase, setFase] = useState<VagaFase>('carregando')
  const jaConsultouProximoMes = useRef(false)
  const onResolvedRef = useRef(onResolved)
  onResolvedRef.current = onResolved

  useEffect(() => {
    if (loading) return
    if (error) {
      // Erro de rede/rota: não esconde o card por falha técnica
      setFase('com-vaga')
      onResolvedRef.current(true)
      return
    }
    if (!horarios) return
    const temSlot =
      (horarios.total || 0) > 0 || (horarios.days || []).some((d) => (d.slots || []).length > 0)
    if (temSlot) {
      setFase('com-vaga')
      onResolvedRef.current(true)
      return
    }
    if (!jaConsultouProximoMes.current) {
      // Mês corrente sem slot livre: tenta o mês seguinte (horários futuros
      // podem estar só no próximo mês)
      jaConsultouProximoMes.current = true
      fetchMes(mesSeguinte(horarios.mes))
      return
    }
    setFase('sem-vaga')
    onResolvedRef.current(false)
  }, [horarios, loading, error, fetchMes])

  if (fase !== 'com-vaga') return null
  return <MentoriaCard mentoria={mentoria} temDesconto={temDesconto} onAbrir={onAbrir} />
}

interface MentoriasListagemProps {
  mentorships: Mentorship[]
  temDesconto: boolean
  onAbrir: (id: string) => void
}

/** Seção de mentorias da página pública: cards APENAS de mentorias ativas com
 *  horário livre futuro. Quando nenhuma tem vaga, mostra 'Novas datas em breve'. */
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
        Mentorias com horários abertos
      </h2>

      {pendentes > 0 && (
        <div className="flex justify-center py-10" role="status">
          <div className="w-8 h-8 border-4 border-[#1C1B18]/20 border-t-[#FDBE2D] rounded-full animate-spin motion-reduce:animate-none" />
        </div>
      )}

      {/* Cards SEMPRE montados: cada um consulta a rota pública de horários e se
          resolve sozinho (card visível ou null). Condicionar a renderização a
          comVagas travava a página num spinner infinito — sem card montado,
          nenhuma consulta a /horarios disparava e onResolved nunca era chamado
          (deadlock: estado só mudava com card montado, card só aparecia com
          estado mudado). A rota /backend/v1/mentorias/{id}/horarios é pública
          (sem auth), então funciona igual deslogado. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
        {mentorships.map((m) => (
          <MentoriaComHorarios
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
