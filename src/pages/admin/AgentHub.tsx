import { useEffect, useState } from 'react'
import { Bot } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'

// ---------------------------------------------------------------------------
// ADMIN > Configurações > Agente de IA no Hub.
// Interruptor ligado/desligado salvo no banco (app_settings.agent_hub_enabled,
// via rotas /backend/v1/admin/agent-hub-flag). DESLIGADO é o padrão: com ele
// assim, o botão do agente e a janela de introdução (sst_agent_intro) ficam
// ocultos em todas as telas do aluno.
// ---------------------------------------------------------------------------

export default function AdminAgentHub() {
  const { toast } = useToast()
  const [enabled, setEnabled] = useState<boolean | null>(null) // null = carregando
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let vivo = true
    pb.send<{ enabled: boolean }>('/backend/v1/admin/agent-hub-flag', { method: 'GET' })
      .then((d) => {
        if (vivo) setEnabled(!!d?.enabled)
      })
      .catch(() => {
        if (vivo) {
          setEnabled(false)
          toast({
            title: 'Erro',
            description: 'Não foi possível carregar o estado do interruptor.',
            variant: 'destructive',
          })
        }
      })
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggle = async (checked: boolean) => {
    setSaving(true)
    const anterior = enabled
    setEnabled(checked) // otimista
    try {
      const res = await pb.send<{ ok: boolean; enabled: boolean }>(
        '/backend/v1/admin/agent-hub-flag',
        { method: 'POST', body: { enabled: checked } },
      )
      setEnabled(!!res?.enabled)
      toast({
        title: checked ? 'Agente de IA ativado' : 'Agente de IA desativado',
        description: checked
          ? 'O botão e a janela de introdução voltam a aparecer no Hub do aluno.'
          : 'O botão e a janela de introdução ficam ocultos no Hub do aluno.',
      })
    } catch (err) {
      setEnabled(anterior) // reverte
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar. Tente novamente.',
        variant: 'destructive',
      })
      console.error('Falha ao salvar interruptor do agente:', err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Agente de IA no Hub</h2>
        <p className="text-slate-500 mt-1">
          Controla se o assistente de IA aparece para os alunos na plataforma.
        </p>
      </div>

      <Card>
        <CardContent className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-primary/15 flex items-center justify-center shrink-0">
                <Bot className="w-6 h-6 text-secondary" />
              </div>
              <div>
                <p className="font-semibold text-slate-800">Agente de IA no Hub</p>
                <p className="text-sm text-slate-500 mt-1 max-w-xl">
                  Com o interruptor <strong>desligado</strong>, o botão flutuante do agente e a
                  janela de apresentação dele ficam ocultos em todas as telas do aluno. Com{' '}
                  <strong>ligado</strong>, voltam a aparecer normalmente.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 pt-1">
              {enabled === null ? (
                <Skeleton className="h-6 w-11 rounded-full" />
              ) : (
                <Switch
                  checked={enabled}
                  onCheckedChange={toggle}
                  disabled={saving}
                  aria-label="Ativar ou desativar o Agente de IA no Hub"
                />
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
