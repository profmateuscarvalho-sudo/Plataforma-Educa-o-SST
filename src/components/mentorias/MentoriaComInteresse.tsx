// INTERESSE EM MENTORIA — Passo 2 (frontend). Envolve o card de mentoria e
// decide, pela MESMA rota pública do calendário de reserva, se a mentoria tem
// horário livre (botão "Ver horários") ou não (selo "Novas datas em breve" +
// botão amarelo "Tenho interesse nesta mentoria"). O card NUNCA é escondido:
// mentoria ativa aparece sempre. Compartilhado pela listagem pública (/mentorias)
// e pela área de mentorias do Hub (/plataforma, view=mentorias).
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, CalendarClock, Check, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Mentorship } from '@/types'
import { useMentorshipVaga } from '@/hooks/use-mentorship-vaga'
import { registrarInteresse } from '@/services/mentorship-interesse'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { InteresseModal } from '@/components/mentorias/InteresseModal'
import pb from '@/lib/pocketbase/client'
import { stripHtml } from '@/lib/utils'
import { mentorshipDiscountedPrice } from '@/lib/plan-access'
import { formatBRL } from '@/lib/pricing'

/** Chave local para "interesse já enviado nesta máquina": o backend dedupea
 * por e-mail, mas o visitante não pode enviar de novo a cada clique. */
const STORAGE_KEY = 'mentorship_interest_sent'

function jaRegistradoLocal(mentorshipId: string): boolean {
  try {
    const lista = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as string[]
    return Array.isArray(lista) && lista.includes(mentorshipId)
  } catch {
    return false
  }
}

function marcarRegistradoLocal(mentorshipId: string) {
  try {
    const lista = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as string[]
    if (!Array.isArray(lista)) return
    const nova = lista.filter((id) => id !== mentorshipId).concat(mentorshipId)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nova.slice(-50)))
  } catch {
    /* storage indisponível: segue sem persistir */
  }
}

const safeFileUrl = (record: unknown, filename?: string): string => {
  if (!filename || !record) return ''
  try {
    return pb.files.getUrl(record as { id: string; collectionId: string }, filename)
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

const MSG_SUCESSO = 'Pronto! Avisaremos você assim que abrirem novas datas.'

interface MentoriaComInteresseProps {
  mentoria: Mentorship
  temDesconto: boolean
  onAbrir: (id: string) => void
  /** Avisa o pai que a consulta de vaga terminou (com ou sem horário livre),
   * para o bloco grande "Novas datas em breve" saber quando aparecer. */
  onResolved?: (temVaga: boolean) => void
}

export function MentoriaComInteresse({
  mentoria,
  temDesconto,
  onAbrir,
  onResolved,
}: MentoriaComInteresseProps) {
  const fase = useMentorshipVaga(mentoria.id)
  const { user } = useAuth()
  const { toast } = useToast()
  const [modalAberto, setModalAberto] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [registrado, setRegistrado] = useState(false)
  const [temInteresseSalvo, setTemInteresseSalvo] = useState(false)

  const onResolvedRef = useRef(onResolved)
  onResolvedRef.current = onResolved
  const resolvedRef = useRef(false)
  useEffect(() => {
    if (fase !== 'carregando' && !resolvedRef.current) {
      resolvedRef.current = true
      onResolvedRef.current?.(fase === 'com-vaga')
    }
  }, [fase])

  useEffect(() => {
    setTemInteresseSalvo(jaRegistradoLocal(mentoria.id))
  }, [mentoria.id])

  const enviarInteresse = useCallback(
    async (dados: { name?: string; email?: string; whatsapp?: string }) => {
      setEnviando(true)
      try {
        await registrarInteresse(mentoria.id, dados)
        marcarRegistradoLocal(mentoria.id)
        setRegistrado(true)
        toast({ title: MSG_SUCESSO })
      } catch (err) {
        toast({
          title: err instanceof Error ? err.message : 'Erro inesperado. Tente novamente.',
          variant: 'destructive',
        })
      } finally {
        setEnviando(false)
      }
    },
    [mentoria.id, toast],
  )

  const aoClicar = useCallback(() => {
    if (registrado || temInteresseSalvo) return
    if (user) {
      // Logado: envia direto (o servidor usa nome/e-mail da conta).
      enviarInteresse({})
    } else {
      setModalAberto(true)
    }
  }, [registrado, temInteresseSalvo, user, enviarInteresse])

  if (fase === 'carregando') return null

  return (
    <>
      <MentoriaCardComInteresse
        mentoria={mentoria}
        temDesconto={temDesconto}
        temVaga={fase === 'com-vaga'}
        onAbrir={onAbrir}
        onInteresse={aoClicar}
        enviando={enviando}
        registrado={registrado || temInteresseSalvo}
      />
      {!user && (
        <InteresseModal
          mentorshipId={mentoria.id}
          mentorshipTitle={mentoria.title}
          open={modalAberto}
          onOpenChange={setModalAberto}
          onSent={() => {
            marcarRegistradoLocal(mentoria.id)
            setRegistrado(true)
            toast({ title: MSG_SUCESSO })
          }}
        />
      )}
    </>
  )
}

// --- card ------------------------------------------------------------------

interface CardProps {
  mentoria: Mentorship
  temDesconto: boolean
  temVaga: boolean
  onAbrir: (id: string) => void
  onInteresse: () => void
  enviando: boolean
  registrado: boolean
}

function MentoriaCardComInteresse({
  mentoria,
  temDesconto,
  temVaga,
  onAbrir,
  onInteresse,
  enviando,
  registrado,
}: CardProps) {
  const fotoUrl = mentoria.mentor_photo ? safeFileUrl(mentoria, mentoria.mentor_photo) : ''
  const tema = temaCurto(mentoria)
  const semVaga = !temVaga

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

        {semVaga && (
          <span className="mt-3 inline-flex items-center gap-1.5 self-start rounded-full border border-[#E4DED1] bg-[#FAF8F3] px-3 py-1 text-xs font-bold text-[#7F7869]">
            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
            Novas datas em breve
          </span>
        )}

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

          {temVaga ? (
            <Button
              className="rounded-full font-bold bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none h-11 px-5 shrink-0"
              onClick={() => onAbrir(mentoria.id)}
              aria-label={`Ver horários de ${mentoria.title}`}
            >
              Ver horários
              <ArrowRight className="w-4 h-4 ml-1.5" aria-hidden="true" />
            </Button>
          ) : registrado ? (
            <Button
              disabled
              className="rounded-full font-bold bg-[#FDBE2D]/40 text-[#1C1B18] shadow-none h-11 px-5 shrink-0 cursor-not-allowed"
            >
              Interesse registrado <Check className="w-4 h-4 ml-1.5" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              className="rounded-full font-bold bg-[#FDBE2D] hover:bg-[#e0a724] text-[#1C1B18] shadow-none h-11 px-5 shrink-0 disabled:opacity-60"
              onClick={onInteresse}
              disabled={enviando}
              aria-label={`Tenho interesse nesta mentoria: ${mentoria.title}`}
            >
              {enviando ? 'Enviando…' : 'Tenho interesse nesta mentoria'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
