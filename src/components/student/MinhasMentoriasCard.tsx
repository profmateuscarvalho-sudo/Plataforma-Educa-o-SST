import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  CalendarClock,
  Clock,
  Video,
  Loader2,
  AlertCircle,
  Hourglass,
  ArrowRight,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/hooks/use-auth'

// ---------------------------------------------------------------------------
// PARTE 2B — CARD "MINHAS MENTORIAS" DO DASHBOARD DO ALUNO (/plataforma)
// Lê mentorship_bookings do PRÓPRIO usuário (a regra de listagem da coleção já
// garante user = auth.id). Duas listas:
//   · Próximas sessões CONFIRMADAS (status 'confirmado', data futura) com
//     mentor, data/hora de Brasília e link da sessão quando existir.
//   · AGUARDANDO PAGAMENTO (status 'reservado' dentro da janela de 30 min).
// ---------------------------------------------------------------------------

interface BookingItem {
  id: string
  status: string
  start_at: string
  expires_at?: string
  meeting_link?: string
  expand?: {
    mentorship?: { title?: string; mentor_name?: string }
    mentor?: { name?: string }
  }
}

const fmtDia = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
})
const fmtHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
})

function nomeMentor(b: BookingItem): string {
  return b.expand?.mentor?.name || b.expand?.mentorship?.mentor_name || 'Mentor a definir'
}

function tituloMentoria(b: BookingItem): string {
  return b.expand?.mentorship?.title || 'Mentoria'
}

export function MinhasMentoriasCard() {
  const { user } = useAuth()
  const [bookings, setBookings] = useState<BookingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    if (!user) {
      setLoading(false)
      return
    }
    try {
      const lista = (await pb.collection('mentorship_bookings').getFullList({
        filter: `user = "${user.id}"`,
        sort: 'start_at',
        expand: 'mentorship,mentor',
      })) as unknown as BookingItem[]
      setBookings(lista || [])
      setError(null)
    } catch {
      setError('Não foi possível carregar suas mentorias.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    carregar()
  }, [carregar])

  const agora = Date.now()
  const confirmadas = bookings.filter(
    (b) => b.status === 'confirmado' && Date.parse(b.start_at) >= agora,
  )
  const aguardando = bookings.filter(
    (b) => b.status === 'reservado' && (!b.expires_at || Date.parse(b.expires_at) > agora),
  )
  const semNada = !loading && !error && confirmadas.length === 0 && aguardando.length === 0

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-primary" aria-hidden="true" />
          Minhas mentorias
        </CardTitle>
        <Button asChild variant="ghost" size="sm" className="text-primary">
          <Link to="/mentorias">
            Ver mentorias
            <ArrowRight className="w-4 h-4 ml-1" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-6 flex items-center justify-center text-muted-foreground gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            Carregando suas mentorias…
          </div>
        ) : error ? (
          <div className="py-4 text-sm text-destructive flex items-center gap-2" role="alert">
            <AlertCircle className="w-4 h-4" aria-hidden="true" />
            {error}
            <Button variant="outline" size="sm" onClick={carregar} className="ml-auto">
              Tentar novamente
            </Button>
          </div>
        ) : semNada ? (
          <p className="py-4 text-sm text-muted-foreground">
            Você ainda não tem mentorias agendadas. Escolha um horário na página de mentorias.
          </p>
        ) : (
          <div className="space-y-5">
            {confirmadas.length > 0 && (
              <section aria-label="Próximas sessões confirmadas">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Próximas sessões confirmadas
                </h3>
                <ul className="space-y-2">
                  {confirmadas.map((b) => (
                    <li
                      key={b.id}
                      className="flex items-start justify-between gap-3 rounded-lg border p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{tituloMentoria(b)}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Com {nomeMentor(b)} ·{' '}
                          <span suppressHydrationWarning>
                            {fmtDia.format(new Date(b.start_at))}
                          </span>{' '}
                          às{' '}
                          <span suppressHydrationWarning>
                            {fmtHora.format(new Date(b.start_at))}
                          </span>{' '}
                          (Brasília)
                        </p>
                      </div>
                      {b.meeting_link ? (
                        <Button asChild size="sm" variant="outline" className="shrink-0">
                          <a href={b.meeting_link} target="_blank" rel="noopener noreferrer">
                            <Video className="w-4 h-4 mr-1.5" aria-hidden="true" />
                            Entrar
                          </a>
                        </Button>
                      ) : (
                        <Badge variant="secondary" className="shrink-0">
                          Confirmada
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {aguardando.length > 0 && (
              <section aria-label="Reservas aguardando pagamento">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Aguardando pagamento
                </h3>
                <ul className="space-y-2">
                  {aguardando.map((b) => (
                    <li
                      key={b.id}
                      className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{tituloMentoria(b)}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Com {nomeMentor(b)} ·{' '}
                          <span suppressHydrationWarning>
                            {fmtDia.format(new Date(b.start_at))}
                          </span>{' '}
                          às{' '}
                          <span suppressHydrationWarning>
                            {fmtHora.format(new Date(b.start_at))}
                          </span>{' '}
                          (Brasília)
                        </p>
                      </div>
                      <Badge className="shrink-0 bg-amber-500 hover:bg-amber-500 text-white gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        Pendente
                      </Badge>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
                  <Hourglass className="w-3 h-3" aria-hidden="true" />
                  Reservas expiram em 30 minutos sem pagamento.
                </p>
              </section>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
