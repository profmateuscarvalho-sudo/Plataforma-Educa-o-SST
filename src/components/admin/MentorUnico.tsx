import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { extrairMensagemErro } from '@/services/mentorias-admin'
import MentorDadosTab from '@/components/admin/MentorDadosTab'
import MentorDisponibilidadeTab from '@/components/admin/MentorDisponibilidadeTab'
import InteressadosTab from '@/components/admin/InteressadosTab'
import type { Mentor, Mentorship } from '@/types'

// ---------------------------------------------------------------------------
// TELA ÚNICA "MENTORES" (admin) — um registro = mentor + sessão + agenda.
// Aba "Mentor": dados pessoais (mentors). Aba "Sessão": dados da mentoria
// (mentorships, price_subscriber vem do servidor — nunca recalculado aqui).
// Aba "Disponibilidade": avulso + recorrência semanal via mentorship_admin_slots.
// ---------------------------------------------------------------------------

interface MentoriaComServidor extends Mentorship {
  price_subscriber?: number
}

interface Props {
  mentorId: string
}

export default function MentorUnico({ mentorId }: Props) {
  const { toast } = useToast()
  const [mentor, setMentor] = useState<Mentor | null>(null)
  const [mentoria, setMentoria] = useState<MentoriaComServidor | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('mentor')

  const carregar = useCallback(async () => {
    setLoading(true)
    try {
      const m = await pb.collection('mentors').getOne<Mentor>(mentorId)
      setMentor(m)
      // Mentoria do mentor: primeiro pela relação mentor=, senão por
      // mentor_name ~ nome do mentor (registros legados sem relação).
      const lista = await pb.collection('mentorships').getList<MentoriaComServidor>(1, 50, {
        sort: '-updated',
      })
      const vinculada =
        lista.items.find((x) => (x.mentor || '') === mentorId) ||
        lista.items.find(
          (x) =>
            !(x.mentor || '') &&
            (m.name || '').trim() &&
            (x.mentor_name || '').trim() &&
            (x.mentor_name || '').toLowerCase().includes((m.name || '').toLowerCase()),
        ) ||
        null
      setMentoria(vinculada)
    } catch (err) {
      toast({
        title: 'Erro ao carregar mentor',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [mentorId, toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function salvarMentor(dados: Partial<Mentor>) {
    if (!mentor) return
    await pb.collection('mentors').update(mentor.id, dados)
    await carregar()
  }

  async function salvarMentoria(dados: Record<string, unknown>) {
    if (!mentoria) return
    await pb.collection('mentorships').update(mentoria.id, dados)
    await carregar()
  }

  /** Vincula a mentoria encontrada por nome ao mentor (grava mentorships.mentor). */
  async function vincularMentoria() {
    if (!mentoria || !mentor) return
    try {
      await pb.collection('mentorships').update(mentoria.id, { mentor: mentor.id })
      toast({ title: 'Mentoria vinculada a este mentor' })
      await carregar()
    } catch (err) {
      toast({
        title: 'Erro ao vincular mentoria',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (!mentor) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          Mentor não encontrado.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {mentor.photo ? (
                <img
                  src={pb.files.getURL(mentor, mentor.photo, { thumb: '100x100' })}
                  alt={mentor.name}
                  className="h-12 w-12 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-sm font-semibold">
                  {mentor.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <CardTitle className="text-lg">{mentor.name}</CardTitle>
                <p className="text-sm text-muted-foreground">{mentor.email || '—'}</p>
              </div>
            </div>
            {mentoria && (
              <Badge variant={mentoria.active ? 'secondary' : 'outline'}>
                {mentoria.active ? 'Ativa' : 'Inativa'}
              </Badge>
            )}
          </div>
          {mentoria && !(mentoria.mentor || '') && (
            <Button variant="outline" size="sm" className="mt-2" onClick={vincularMentoria}>
              Vincular a mentoria “{mentoria.title}” a este mentor
            </Button>
          )}
        </CardHeader>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="mentor">Mentor</TabsTrigger>
          <TabsTrigger value="sessao">Sessão</TabsTrigger>
          <TabsTrigger value="disponibilidade">Disponibilidade</TabsTrigger>
          <TabsTrigger value="interessados">Interessados</TabsTrigger>
        </TabsList>

        <TabsContent value="mentor" className="mt-4">
          <MentorDadosTab mentor={mentor} onSalvar={salvarMentor} />
        </TabsContent>

        <TabsContent value="sessao" className="mt-4">
          {mentoria ? (
            <MentorSessaoTabInterna
              mentoria={mentoria}
              onSalvar={salvarMentoria}
              onChangeTab={setTab}
            />
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                Nenhuma mentoria vinculada a este mentor. Crie a mentoria em “Mentorias” e selecione
                este mentor.
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="disponibilidade" className="mt-4">
          <MentorDisponibilidadeTab mentorId={mentor.id} mentoria={mentoria} />
        </TabsContent>

        <TabsContent value="interessados" className="mt-4">
          <InteressadosTab mentoriaId={mentoria?.id || null} mentoriaTitulo={mentoria?.title} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

// --- aba Sessão inline (pequena; o grosso está nas abas próprias) ------------

function MentorSessaoTabInterna({
  mentoria,
  onSalvar,
  onChangeTab,
}: {
  mentoria: MentoriaComServidor
  onSalvar: (dados: Record<string, unknown>) => Promise<void>
  onChangeTab: (tab: string) => void
}) {
  const { toast } = useToast()
  const [title, setTitle] = useState(mentoria.title || '')
  const [description, setDescription] = useState(mentoria.description || '')
  const [price, setPrice] = useState(String(mentoria.price ?? ''))
  const [sessionMinutes, setSessionMinutes] = useState(String(mentoria.session_minutes || 60))
  const [active, setActive] = useState(!!mentoria.active)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    setTitle(mentoria.title || '')
    setDescription(mentoria.description || '')
    setPrice(String(mentoria.price ?? ''))
    setSessionMinutes(String(mentoria.session_minutes || 60))
    setActive(!!mentoria.active)
  }, [mentoria])

  async function salvar() {
    setSalvando(true)
    try {
      await onSalvar({
        title,
        description,
        price: Number(price.replace(',', '.')) || 0,
        session_minutes: Number(sessionMinutes) || 0,
        active,
      })
      toast({ title: 'Sessão salva' })
    } catch (err) {
      toast({
        title: 'Erro ao salvar sessão',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Dados da sessão</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="sessao-titulo">Título</Label>
          <Input id="sessao-titulo" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sessao-descricao">Descrição</Label>
          <Textarea
            id="sessao-descricao"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sessao-preco">Preço (R$)</Label>
            <Input
              id="sessao-preco"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sessao-duracao">Duração (min)</Label>
            <Input
              id="sessao-duracao"
              inputMode="numeric"
              value={sessionMinutes}
              onChange={(e) => setSessionMinutes(e.target.value)}
            />
          </div>
        </div>
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <Label htmlFor="sessao-ativa">Sessão ativa</Label>
            <p className="text-xs text-muted-foreground">
              Sessões inativas não aparecem para reserva na plataforma.
            </p>
          </div>
          <Switch id="sessao-ativa" checked={active} onCheckedChange={setActive} />
        </div>

        {mentoria.price_subscriber != null && mentoria.price_subscriber !== mentoria.price && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Preço para assinantes Prata/Ouro (desconto 30% calculado no servidor):{' '}
            <strong>
              {mentoria.price_subscriber.toLocaleString('pt-BR', {
                style: 'currency',
                currency: 'BRL',
              })}
            </strong>
          </div>
        )}

        <div className="flex gap-2">
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar sessão'}
          </Button>
          <Button variant="outline" onClick={() => onChangeTab('disponibilidade')}>
            Ir para Disponibilidade
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
