import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, Link2, Loader2, RefreshCcw, ScrollText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  SessaoAdmin,
  extrairMensagemErro,
  gerarLinkSessao,
  getSessoesAdmin,
} from '@/services/mentorias-admin'
import { formatarDataSessao, formatarHoraSessao, rotuloStatus } from '@/lib/mentor-sessao-data'

// ---------------------------------------------------------------------------
// PAINEL ADMIN DE MENTORIAS (rodada 2b — Mentoria Meet).
// Filtros no topo (status, mentor, período), lista de cards e log_integracao
// já sanitizado pelo servidor (sem tokens/segredos).
// "Gerar link novamente" aparece para link_status='erro_link' e chama a rota
// idempotente POST /backend/v1/admin/mentorias/gerar-link.
// ---------------------------------------------------------------------------

const STATUS_OPCOES = [
  { valor: 'todos', rotulo: 'Todos os status' },
  { valor: 'reservado', rotulo: 'Reservado' },
  { valor: 'confirmado', rotulo: 'Confirmado' },
  { valor: 'concluido', rotulo: 'Realizada' },
  { valor: 'nao_compareceu', rotulo: 'Não compareceu' },
  { valor: 'cancelado', rotulo: 'Cancelado' },
]

function rotuloLinkStatus(ls: string): {
  texto: string
  variante: 'default' | 'secondary' | 'destructive' | 'outline'
} {
  switch (ls) {
    case 'ok':
      return { texto: 'Link OK', variante: 'default' }
    case 'pendente':
      return { texto: 'Link pendente', variante: 'secondary' }
    case 'erro_link':
      return { texto: 'Erro no link', variante: 'destructive' }
    case 'falha_final':
      return { texto: 'Falha final', variante: 'destructive' }
    default:
      return { texto: 'Sem link', variante: 'outline' }
  }
}

function LogIntegracao({
  sessaoId,
  log,
}: {
  sessaoId: string
  log: SessaoAdmin['log_integracao']
}) {
  const [aberto, setAberto] = useState(false)
  if (!log || (Array.isArray(log) && log.length === 0)) return null

  const entradas = Array.isArray(log) ? log : [log]

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-controls={`log-${sessaoId}`}
      >
        <ScrollText className="h-3.5 w-3.5" /> Log de integração ({entradas.length})
      </Button>
      {aberto && (
        <pre
          id={`log-${sessaoId}`}
          className="max-h-56 overflow-auto rounded-md bg-muted p-2 text-[11px] leading-relaxed whitespace-pre-wrap break-all"
        >
          {JSON.stringify(entradas, null, 2)}
        </pre>
      )}
    </div>
  )
}

function SkeletonCard() {
  return (
    <div className="rounded-lg border p-4 space-y-2">
      <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
      <div className="h-3 w-1/2 rounded bg-muted animate-pulse" />
      <div className="h-3 w-1/4 rounded bg-muted animate-pulse" />
    </div>
  )
}

export default function PainelMentorias() {
  const [sessoes, setSessoes] = useState<SessaoAdmin[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [gerando, setGerando] = useState<string | null>(null)
  const [msgLink, setMsgLink] = useState<{ id: string; texto: string; ok: boolean } | null>(null)

  const [fStatus, setFStatus] = useState('todos')
  const [fMentor, setFMentor] = useState('')
  const [fDe, setFDe] = useState('')
  const [fAte, setFAte] = useState('')

  const carregar = useCallback(async () => {
    setLoading(true)
    setErro(null)
    try {
      const lista = await getSessoesAdmin({
        status: fStatus === 'todos' ? '' : fStatus,
        mentor: fMentor,
        de: fDe,
        ate: fAte,
      })
      setSessoes(lista)
    } catch (e) {
      console.error('Falha ao carregar sessões (admin):', e)
      setErro(extrairMensagemErro(e))
    } finally {
      setLoading(false)
    }
  }, [fStatus, fMentor, fDe, fAte])

  useEffect(() => {
    carregar()
  }, [carregar])

  const gerarLink = async (s: SessaoAdmin) => {
    setGerando(s.id)
    setMsgLink(null)
    try {
      const res = await gerarLinkSessao(s.id)
      setMsgLink({
        id: s.id,
        ok: true,
        texto: res.ja_existia
          ? 'Evento já existia — link mantido (nenhum evento recriado).'
          : 'Link criado com sucesso.',
      })
      await carregar()
    } catch (e) {
      setMsgLink({ id: s.id, ok: false, texto: extrairMensagemErro(e) })
    } finally {
      setGerando(null)
    }
  }

  const limparFiltros = () => {
    setFStatus('todos')
    setFMentor('')
    setFDe('')
    setFAte('')
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Sessões de mentoria</h1>
        <p className="text-sm text-muted-foreground">
          Reservas, links do Google Meet e log de integração das sessões.
        </p>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="f-status">Status</Label>
            <Select value={fStatus} onValueChange={setFStatus}>
              <SelectTrigger id="f-status">
                <SelectValue placeholder="Todos os status" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPCOES.map((o) => (
                  <SelectItem key={o.valor} value={o.valor}>
                    {o.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-mentor">Mentor (nome)</Label>
            <Input
              id="f-mentor"
              value={fMentor}
              onChange={(e) => setFMentor(e.target.value)}
              placeholder="Ex.: Mateus"
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-de">De</Label>
            <Input id="f-de" type="date" value={fDe} onChange={(e) => setFDe(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-ate">Até</Label>
            <Input id="f-ate" type="date" value={fAte} onChange={(e) => setFAte(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={limparFiltros}>
              Limpar
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={carregar}
              aria-label="Recarregar lista"
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCcw className="h-4 w-4" />
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {erro && (
        <p className="text-sm text-destructive" role="alert">
          {erro}
        </p>
      )}

      {loading ? (
        <div className="space-y-3">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : sessoes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma sessão encontrada com esses filtros.
        </p>
      ) : (
        <div className="space-y-3">
          {sessoes.map((s) => {
            const ls = rotuloLinkStatus(s.link_status)
            return (
              <Card key={s.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{s.title || 'Mentoria'}</p>
                      <p className="text-sm text-muted-foreground">
                        Mentorado: {s.aluno_nome || '-'} · Mentor: {s.mentor_nome || '-'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{rotuloStatus(s.status)}</Badge>
                      <Badge variant={ls.variante}>{ls.texto}</Badge>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CalendarClock className="h-4 w-4 shrink-0" />
                    <span>
                      {formatarDataSessao(s.start_at)} · {formatarHoraSessao(s.start_at)} às{' '}
                      {formatarHoraSessao(s.end_at)} (Brasília)
                    </span>
                  </div>

                  {s.meet_link && (
                    <div className="flex items-center gap-2 text-sm">
                      <Link2 className="h-4 w-4 shrink-0" />
                      <a
                        href={s.meet_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all text-primary underline-offset-4 hover:underline"
                      >
                        {s.meet_link}
                      </a>
                    </div>
                  )}

                  {s.link_status === 'erro_link' && (
                    <div className="space-y-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => gerarLink(s)}
                        disabled={gerando === s.id}
                      >
                        {gerando === s.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Link2 className="h-4 w-4" />
                        )}
                        Gerar link novamente
                      </Button>
                      {msgLink && msgLink.id === s.id && (
                        <p
                          className={
                            msgLink.ok ? 'text-xs text-green-600' : 'text-xs text-destructive'
                          }
                        >
                          {msgLink.texto}
                        </p>
                      )}
                    </div>
                  )}

                  <LogIntegracao sessaoId={s.id} log={s.log_integracao} />
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
