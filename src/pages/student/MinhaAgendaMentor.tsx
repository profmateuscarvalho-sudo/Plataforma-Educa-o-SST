import { useEffect, useState } from 'react'
import { RefreshCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { MentorSessaoCard } from '@/components/mentorias/MentorSessaoCard'
import { useMentorSessoes } from '@/hooks/use-mentor-sessoes'
import { PageHeader } from '@/components/PageHeader'

// ---------------------------------------------------------------------------
// ÁREA DO MENTOR (rodada 2b — Mentoria Meet).
// Próximas sessões com a MESMA janela do botão "Entrar" do mentorado
// (10 min antes do início até o fim), anotações privadas por sessão e
// marcação de realizada / não compareceu após o horário.
// ---------------------------------------------------------------------------

export default function MinhaAgendaMentor() {
  const { proximas, encerradas, loading, error, refetch } = useMentorSessoes()
  const [agora, setAgora] = useState(() => Date.now())

  // Tick de 30 s para a janela do botão Entrar abrir/fechar sozinha.
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 space-y-6">
      <div className="flex items-start justify-between gap-2">
        <PageHeader
          title="Minha agenda de mentorias"
          description="Sessões agendadas com seus mentorados"
        />
        <Button variant="ghost" size="icon" onClick={refetch} aria-label="Recarregar sessões">
          <RefreshCcw className="h-4 w-4" />
        </Button>
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          <section aria-labelledby="proximas-title" className="space-y-3">
            <h2 id="proximas-title" className="text-lg font-semibold">
              Próximas sessões
            </h2>
            {proximas.length === 0 ? (
              <p className="text-sm text-muted-foreground">Você ainda não tem sessões agendadas.</p>
            ) : (
              <div className="space-y-3">
                {proximas.map((s) => (
                  <MentorSessaoCard key={s.id} sessao={s} agora={agora} onAtualizada={refetch} />
                ))}
              </div>
            )}
          </section>

          {encerradas.length > 0 && (
            <section aria-labelledby="encerradas-title" className="space-y-3">
              <h2 id="encerradas-title" className="text-lg font-semibold">
                Encerradas / a encerrar
              </h2>
              <p className="text-xs text-muted-foreground">
                Marque como “realizada” ou “não compareceu” as sessões que já passaram.
              </p>
              <div className="space-y-3">
                {encerradas.map((s) => (
                  <MentorSessaoCard key={s.id} sessao={s} agora={agora} onAtualizada={refetch} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
