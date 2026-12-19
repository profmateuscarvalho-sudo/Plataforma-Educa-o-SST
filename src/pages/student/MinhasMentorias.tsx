import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { useMinhasMentorias, getBookingMeetLink } from '@/hooks/use-minhas-mentorias'
import { useMentorshipHorarios } from '@/hooks/use-mentorship-horarios'
import {
  cancelarMentoria,
  reagendarMentoria,
  extrairMensagemErro,
} from '@/services/minhas-mentorias'
import { MentorshipBooking, Mentorship } from '@/types'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useToast } from '@/hooks/use-toast'
import { CalendarioMentoria } from '@/components/mentorias/CalendarioMentoria'
import { BackToHub } from '@/components/student/BackToHub'
import {
  CalendarDays,
  Clock,
  User,
  Video,
  Loader2,
  CalendarX2,
  CalendarClock,
  Pencil,
  ChevronRight,
} from 'lucide-react'
import { formatCreationDate } from '@/lib/date-utils'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// "Minhas mentorias" — área do mentorado (/plataforma/minhas-mentorias).
// Duas seções: Próximas (confirmada/reservado) e Realizadas (concluido,
// cancelado, não compareceu). Entrar na mentoria abre o meet_link — só de
// 10 min antes do início até o fim da sessão. Reagendar/Cancelar somem a
// menos de 24h do início.
// ---------------------------------------------------------------------------

const MIN_ANTES_ENTRADA_MS = 10 * 60 * 1000 // 10 min antes do início
const LIMITE_EDICAO_MS = 24 * 60 * 60 * 1000 // 24h antes do início

/** Formata "2026-12-20 19:00:00.000Z" → "20/12/2026" (fuso de Brasília). */
function formatarData(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
}

/** "2026-12-20 19:00:00.000Z" → "19:00" (fuso de Brasília). */
function formatarHora(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '--:--'
  return d.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  })
}

type StatusBadgeVariant = 'confirmada' | 'reservado' | 'cancelada' | 'realizada' | 'nao_compareceu'

const STATUS_CONFIG: Record<StatusBadgeVariant, { label: string; className: string }> = {
  confirmada: {
    label: 'Confirmada',
    className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  reservado: {
    label: 'Aguardando pagamento',
    className: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  cancelada: {
    label: 'Cancelada',
    className: 'bg-red-100 text-red-800 border-red-200',
  },
  realizada: {
    label: 'Realizada',
    className: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  nao_compareceu: {
    label: 'Não compareceu',
    className: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  },
}

function statusParaBadge(b: MentorshipBooking): StatusBadgeVariant {
  switch (String(b.status)) {
    case 'confirmado':
      return 'confirmada'
    case 'reservado':
      return 'reservado'
    case 'cancelado':
      return 'cancelada'
    case 'concluido':
      return 'realizada'
    case 'nao_compareceu':
      return 'nao_compareceu'
    default:
      return 'reservado'
  }
}

interface SessaoCardProps {
  booking: MentorshipBooking
  agora: Date
  onReagendar: (b: MentorshipBooking) => void
  onCancelar: (b: MentorshipBooking) => void
  cancelando: boolean
}

function SessaoCard({ booking: b, agora, onReagendar, onCancelar, cancelando }: SessaoCardProps) {
  const startMs = new Date(b.start_at).getTime()
  const endMs = new Date(b.end_at).getTime()
  const emAndamento = agora.getTime() >= startMs && agora.getTime() < endMs
  const podeEntrar =
    String(b.status) === 'confirmado' &&
    getBookingMeetLink(b) !== '' &&
    agora.getTime() >= startMs - MIN_ANTES_ENTRADA_MS &&
    agora.getTime() < endMs
  const foraDaJanela = String(b.status) === 'confirmado' && !podeEntrar
  const podeEditar =
    (String(b.status) === 'confirmado' || String(b.status) === 'reservado') &&
    startMs - agora.getTime() > LIMITE_EDICAO_MS
  const badge = STATUS_CONFIG[statusParaBadge(b)]
  const mentorNome = b.expand?.mentor?.name || 'Mentor'
  const mentoriaTitulo = b.expand?.mentorship?.title || 'Mentoria'
  const meetLink = getBookingMeetLink(b)

  return (
    <Card className="border-border shadow-sm rounded-[28px] overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <p className="label-overline mb-1">{mentoriaTitulo}</p>
            <CardTitle className="font-serif text-lg font-bold text-foreground leading-tight">
              Sessão com {mentorNome}
            </CardTitle>
          </div>
          <Badge className={cn('rounded-full border font-semibold shrink-0', badge.className)}>
            {badge.label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4" aria-hidden="true" />
            {formatarData(b.start_at)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4" aria-hidden="true" />
            {formatarHora(b.start_at)} às {formatarHora(b.end_at)} (Brasília)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <User className="w-4 h-4" aria-hidden="true" />
            {mentorNome}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {podeEntrar ? (
            <Button asChild className="rounded-full bg-primary hover:bg-primary/90 font-bold">
              <a href={meetLink} target="_blank" rel="noopener noreferrer">
                <Video className="w-4 h-4 mr-2" aria-hidden="true" />
                Entrar na mentoria
              </a>
            </Button>
          ) : foraDaJanela ? (
            <span className="text-xs font-semibold text-muted-foreground inline-flex items-center gap-1.5">
              <Video className="w-4 h-4" aria-hidden="true" />
              {emAndamento ? 'Sessão em andamento' : 'Disponível 10 min antes'}
            </span>
          ) : null}

          {podeEditar && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full border-border text-foreground hover:bg-muted"
                onClick={() => onReagendar(b)}
                disabled={cancelando}
              >
                <Pencil className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Reagendar
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full text-danger hover:bg-danger/10 hover:text-danger"
                onClick={() => onCancelar(b)}
                disabled={cancelando}
              >
                <CalendarX2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Cancelar
              </Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

interface ReagendarDialogProps {
  booking: MentorshipBooking | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirmado: () => void
}

function ReagendarDialog({ booking, open, onOpenChange, onConfirmado }: ReagendarDialogProps) {
  const { toast } = useToast()
  const { user } = useAuth()
  const [salvando, setSalvando] = useState(false)

  // Prata/Ouro veem o preço com desconto, igual à página pública de mentoria.
  const temDesconto = !!user && (user.plan_tier === 'prata' || user.plan_tier === 'ouro')
  const mentoria = booking?.expand?.mentorship as Mentorship | undefined
  const mentorshipId = mentoria?.id || booking?.mentorship || ''
  const precoCheio = Number(mentoria?.price || 0)

  const reagendar = async (date: string, time: string) => {
    if (!booking || !mentorshipId) return
    setSalvando(true)
    try {
      await reagendarMentoria(booking.id, { date, time, mentorshipId })
      toast({
        title: 'Mentoria reagendada',
        description: 'O novo horário foi confirmado e a agenda do mentor foi atualizada.',
      })
      onOpenChange(false)
      onConfirmado()
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível reagendar',
        description: extrairMensagemErro(err),
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-bold text-foreground">
            Reagendar mentoria
          </DialogTitle>
          <DialogDescription>
            Escolha um novo horário na agenda de {booking?.expand?.mentor?.name || 'seu mentor'}. O
            link da reunião continua o mesmo.
          </DialogDescription>
        </DialogHeader>
        {booking && mentorshipId ? (
          <>
            <CalendarioReagendar
              mentorshipId={mentorshipId}
              mentorNome={booking?.expand?.mentor?.name || undefined}
              temDesconto={temDesconto}
              onEscolherSlot={reagendar}
            />
            <DialogFooter className="sm:justify-start">
              <p className="text-xs text-muted-foreground">
                Reagendamento permitido até 24 horas antes do início da sessão.
              </p>
            </DialogFooter>
          </>
        ) : (
          <p className="text-sm text-muted-foreground py-4">
            Não foi possível carregar os dados desta reserva.
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** Embala o calendário público, resolvendo o slotId (não só date/hora). */
function CalendarioReagendar({
  mentorshipId,
  mentorNome,
  temDesconto,
  onEscolherSlot,
}: {
  mentorshipId: string
  mentorNome?: string
  temDesconto: boolean
  onEscolherSlot: (date: string, time: string) => void
}) {
  const { horarios, loading, error, fetchMes } = useMentorshipHorarios(mentorshipId)

  return (
    <div className="mt-2">
      {error ? (
        <p className="text-sm text-danger py-4" role="alert">
          {error}
        </p>
      ) : loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          Carregando horários…
        </div>
      ) : !horarios || horarios.days.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4">
          Nenhum horário disponível no momento. Fale com a equipe para novas datas.
        </p>
      ) : (
        <CalendarioMentoria
          horarios={horarios}
          loading={loading}
          error={error}
          fetchMes={fetchMes}
          temDesconto={temDesconto}
          mentorNome={mentorNome}
          onReservar={(slot) => onEscolherSlot(slot.date, slot.time)}
        />
      )}
    </div>
  )
}

export default function MinhasMentorias() {
  const { user, loading: authLoading } = useAuth()
  const { toast } = useToast()
  const { proximas, realizadas, loading, error, refetch } = useMinhasMentorias()
  const [agora, setAgora] = useState(() => new Date())
  const [cancelarAlvo, setCancelarAlvo] = useState<MentorshipBooking | null>(null)
  const [reagendarAlvo, setReagendarAlvo] = useState<MentorshipBooking | null>(null)
  const [reagendarOpen, setReagendarOpen] = useState(false)
  const [cancelando, setCancelando] = useState(false)

  // Relógio para as janelas de "entrar" (10 min antes) e edição (24h antes).
  // Atualiza a cada 30s — suficiente para janelas de minutos.
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  const confirmarCancelamento = async () => {
    if (!cancelarAlvo) return
    setCancelando(true)
    try {
      await cancelarMentoria(cancelarAlvo.id)
      toast({
        title: 'Mentoria cancelada',
        description: 'Sua reserva foi cancelada e o horário voltou para a agenda pública.',
      })
      setCancelarAlvo(null)
      refetch()
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível cancelar',
        description: extrairMensagemErro(err),
      })
    } finally {
      setCancelando(false)
    }
  }

  if (authLoading || loading) {
    return (
      <div className="p-12 text-center text-muted-foreground font-medium text-sm">Carregando…</div>
    )
  }

  if (!user) return null

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-background text-foreground">
      <div className="bg-background border-b border-border py-8 md:py-10">
        <div className="container px-4 max-w-4xl mx-auto">
          <BackToHub className="mb-4 border-[1.5px] border-foreground bg-transparent text-foreground hover:bg-muted rounded-full min-h-[44px] px-5" />
          <span className="label-overline block mb-1">Área do mentorado</span>
          <h1 className="font-serif text-3xl md:text-4xl font-bold text-foreground tracking-tight">
            Minhas mentorias
          </h1>
          <p className="text-muted-foreground text-sm mt-2">
            Suas sessões, com data e horário de Brasília. O link da reunião fica disponível 10
            minutos antes do início.
          </p>
        </div>
      </div>

      <div className="container px-4 max-w-4xl mx-auto py-8 md:py-10 space-y-10">
        {error && (
          <div
            className="bg-card border border-border rounded-[28px] p-6 text-sm text-danger"
            role="alert"
          >
            {error}
            <div className="mt-3">
              <Button variant="outline" size="sm" onClick={refetch}>
                Tentar novamente
              </Button>
            </div>
          </div>
        )}

        <section aria-labelledby="proximas-mentorias">
          <h2
            id="proximas-mentorias"
            className="font-serif text-2xl font-bold text-foreground mb-5 flex items-center gap-2"
          >
            <CalendarClock className="w-5 h-5 text-primary" aria-hidden="true" />
            Próximas
          </h2>
          {proximas.length === 0 ? (
            <div className="bg-card border border-border rounded-[28px] p-10 text-center space-y-4">
              <CalendarDays
                className="w-12 h-12 text-muted-foreground/50 mx-auto"
                aria-hidden="true"
              />
              <p className="font-serif text-lg font-semibold text-foreground">
                Nenhuma mentoria agendada
              </p>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                Você ainda não tem sessões futuras. Veja os horários disponíveis e reserve a sua.
              </p>
              <Button asChild className="rounded-full bg-primary hover:bg-primary/90 font-bold">
                <Link to="/mentorias">
                  Ver horários disponíveis
                  <ChevronRight className="w-4 h-4 ml-1" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {proximas.map((b) => (
                <SessaoCard
                  key={b.id}
                  booking={b}
                  agora={agora}
                  onReagendar={(bk) => {
                    setReagendarAlvo(bk)
                    setReagendarOpen(true)
                  }}
                  onCancelar={setCancelarAlvo}
                  cancelando={cancelando}
                />
              ))}
            </div>
          )}
        </section>

        {realizadas.length > 0 && (
          <section aria-labelledby="realizadas-mentorias">
            <h2
              id="realizadas-mentorias"
              className="font-serif text-2xl font-bold text-foreground mb-5"
            >
              Realizadas
            </h2>
            <div className="space-y-4">
              {realizadas.map((b) => (
                <SessaoCard
                  key={b.id}
                  booking={b}
                  agora={agora}
                  onReagendar={() => {}}
                  onCancelar={() => {}}
                  cancelando={cancelando}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      <AlertDialog open={!!cancelarAlvo} onOpenChange={(o) => !o && setCancelarAlvo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar esta mentoria?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelarAlvo && (
                <>
                  A sessão de {formatarData(cancelarAlvo.start_at)} às{' '}
                  {formatarHora(cancelarAlvo.start_at)} com{' '}
                  {cancelarAlvo.expand?.mentor?.name || 'seu mentor'} será cancelada e o horário
                  voltará para a agenda pública. Essa ação não pode ser desfeita.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelando}>Manter reserva</AlertDialogCancel>
            <AlertDialogAction
              className="bg-danger hover:bg-danger/90 text-white"
              disabled={cancelando}
              onClick={(e) => {
                e.preventDefault()
                confirmarCancelamento()
              }}
            >
              {cancelando ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                  Cancelando…
                </>
              ) : (
                'Sim, cancelar'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReagendarDialog
        booking={reagendarAlvo}
        open={reagendarOpen}
        onOpenChange={setReagendarOpen}
        onConfirmado={refetch}
      />
    </div>
  )
}
