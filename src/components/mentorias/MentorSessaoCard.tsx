import { useState } from 'react'
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Loader2,
  LogIn,
  Save,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  SessaoMentor,
  extrairMensagemErro,
  marcarStatusSessao,
  salvarAnotacao,
} from '@/services/mentor-area'
import { podeEntrarAgora } from '@/hooks/use-mentor-sessoes'
import { formatarDataSessao, formatarHoraSessao, rotuloStatus } from '@/lib/mentor-sessao-data'

// ---------------------------------------------------------------------------
// Card de uma sessão na ÁREA DO MENTOR. Mesma identidade visual da
// plataforma (shadcn/Badge/Button). A janela do botão "Entrar" é idêntica à
// do mentorado: ativa de 10 min antes do início até o fim da sessão.
// ---------------------------------------------------------------------------

const MIN_ANTES_ENTRADA_MS = 10 * 60 * 1000

interface Props {
  sessao: SessaoMentor
  agora: number
  onAtualizada: () => void
}

export function MentorSessaoCard({ sessao, agora, onAtualizada }: Props) {
  const [anotacao, setAnotacao] = useState(sessao.anotacao || '')
  const [salvandoAnot, setSalvandoAnot] = useState(false)
  const [anotSalva, setAnotSalva] = useState(false)
  const [marcando, setMarcando] = useState<'realizada' | 'nao_compareceu' | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const startMs = new Date(sessao.start_at).getTime()
  const fimMs = new Date(sessao.end_at).getTime()
  const podeEntrar = podeEntrarAgora(sessao, agora)
  const faltamMin = Math.max(0, Math.ceil((startMs - MIN_ANTES_ENTRADA_MS - agora) / 60000))
  const passou = agora >= fimMs

  const salvarAnot = async () => {
    setSalvandoAnot(true)
    setErro(null)
    setAnotSalva(false)
    try {
      await salvarAnotacao(sessao.id, anotacao.trim())
      setAnotSalva(true)
      setTimeout(() => setAnotSalva(false), 2500)
      onAtualizada()
    } catch (e) {
      setErro(extrairMensagemErro(e))
    } finally {
      setSalvandoAnot(false)
    }
  }

  const marcar = async (resultado: 'realizada' | 'nao_compareceu') => {
    setMarcando(resultado)
    setErro(null)
    try {
      await marcarStatusSessao(sessao.id, resultado)
      onAtualizada()
    } catch (e) {
      setErro(extrairMensagemErro(e))
    } finally {
      setMarcando(null)
    }
  }

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium truncate">{sessao.aluno_nome || 'Mentorado'}</p>
            <p className="text-sm text-muted-foreground truncate">{sessao.title}</p>
          </div>
          <Badge variant={sessao.status === 'confirmado' ? 'default' : 'secondary'}>
            {rotuloStatus(sessao.status)}
          </Badge>
        </div>

        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <CalendarClock className="h-4 w-4 shrink-0" />
          <span>
            {formatarDataSessao(sessao.start_at)} · {formatarHoraSessao(sessao.start_at)} às{' '}
            {formatarHoraSessao(sessao.end_at)} (Brasília)
          </span>
        </div>

        {/* Botão Entrar — mesma janela do mentorado */}
        <div>
          {podeEntrar ? (
            <Button asChild className="w-full">
              <a href={sessao.meet_link} target="_blank" rel="noopener noreferrer">
                <LogIn className="h-4 w-4" /> Entrar na mentoria
              </a>
            </Button>
          ) : (
            <Button disabled className="w-full">
              <LogIn className="h-4 w-4" />
              {sessao.status === 'cancelado'
                ? 'Sessão cancelada'
                : sessao.status === 'concluido' || sessao.status === 'nao_compareceu'
                  ? 'Sessão encerrada'
                  : !sessao.meet_link
                    ? 'Link ainda não disponível'
                    : `Disponível ${faltamMin > 0 ? `em ${faltamMin} min` : '10 min antes'}`}
            </Button>
          )}
        </div>

        {/* Anotação privada — visível só para o mentor/admin */}
        <div className="space-y-1.5">
          <Label htmlFor={`anot-${sessao.id}`} className="text-xs flex items-center gap-1">
            <ClipboardList className="h-3.5 w-3.5" /> Anotação privada (só você e a equipe veem)
          </Label>
          <Textarea
            id={`anot-${sessao.id}`}
            value={anotacao}
            onChange={(e) => {
              setAnotacao(e.target.value)
              setAnotSalva(false)
            }}
            placeholder="Ex.: pauta combinada, materiais indicados, próximos passos…"
            rows={3}
            maxLength={5000}
          />
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={salvarAnot}
              disabled={salvandoAnot}
            >
              {salvandoAnot ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Salvar anotação
            </Button>
            {anotSalva && (
              <span className="text-xs text-green-600 flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Salva
              </span>
            )}
          </div>
        </div>

        {/* Ações pós-sessão */}
        {(passou || sessao.status === 'concluido' || sessao.status === 'nao_compareceu') &&
          sessao.status !== 'cancelado' && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t">
              <span className="text-xs text-muted-foreground">Encerrar sessão como:</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => marcar('realizada')}
                disabled={marcando !== null || sessao.status === 'concluido'}
              >
                {marcando === 'realizada' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Realizada
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => marcar('nao_compareceu')}
                disabled={marcando !== null || sessao.status === 'nao_compareceu'}
              >
                {marcando === 'nao_compareceu' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                Não compareceu
              </Button>
            </div>
          )}

        {erro && <p className="text-sm text-destructive">{erro}</p>}
      </CardContent>
    </Card>
  )
}
