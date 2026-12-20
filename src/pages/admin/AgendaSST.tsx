// Página ADMIN da Agenda SST (/admin/agenda-sst).
// Abas: Publicados / Sugestões pendentes (contador) / Recusados.
// CRUD completo dos campos da sst_agenda (o admin já pode tudo pelas regras).
import { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Card, CardContent } from '@/components/ui/card'
import {
  AgendaEventoFormDialog,
  type AgendaEventoFormData,
} from '@/components/admin/AgendaEventoFormDialog'
import { useToast } from '@/hooks/use-toast'
import { Loader2, Plus, Pencil, Trash2, Check, X, CalendarDays, MapPin, Globe } from 'lucide-react'

export const TIPOS_EVENTO = [
  'Congresso',
  'Feira',
  'Seminário',
  'Workshop',
  'Webinar ou live',
  'Curso',
  'Campanha ou data comemorativa',
  'Outro',
] as const

type Modo = 'Presencial' | 'Online' | 'Híbrido'
type Preco = 'Gratuito' | 'Pago'
type Status = 'pendente' | 'publicado' | 'recusado'

export type AgendaEvento = {
  id: string
  title: string
  organizer: string
  type: string
  start_date: string
  end_date: string
  mode: Modo | ''
  city: string
  uf: string
  venue: string
  link: string
  price: Preco | ''
  image: string
  description: string
  featured: boolean
  status: Status
  submitted_by: string
  contact_email: string
  created: string
  updated: string
  expand?: { submitted_by?: { id: string; name: string; email: string } }
}

const COL = 'sst_agenda'
const BASE_FIELDS =
  'id,title,organizer,type,start_date,end_date,mode,city,uf,venue,link,price,image,description,featured,status,submitted_by,contact_email,created,updated,expand.submitted_by.id,expand.submitted_by.name,expand.submitted_by.email'

function mapRecord(r: any): AgendaEvento {
  return {
    id: r.id,
    title: r.title ?? '',
    organizer: r.organizer ?? '',
    type: r.type ?? '',
    start_date: r.start_date ?? '',
    end_date: r.end_date ?? '',
    mode: r.mode ?? '',
    city: r.city ?? '',
    uf: r.uf ?? '',
    venue: r.venue ?? '',
    link: r.link ?? '',
    price: r.price ?? '',
    image: r.image ?? '',
    description: r.description ?? '',
    featured: !!r.featured,
    status: r.status ?? 'pendente',
    submitted_by: typeof r.submitted_by === 'string' ? r.submitted_by : (r.submitted_by?.id ?? ''),
    contact_email: r.contact_email ?? '',
    created: r.created ?? '',
    updated: r.updated ?? '',
    expand: r.expand,
  }
}

// DATA PURA: mostra a parte AAAA-MM-DD gravada, sem converter fuso
// (new Date('2027-11-27') cai no dia 26 em horário de Brasília).
function fmtData(iso: string) {
  const pura = (iso || '').slice(0, 10)
  if (!pura) return ''
  const [y, m, d] = pura.split('-').map(Number)
  if (!y || !m || !d) return iso.slice(0, 10)
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

export default function AdminAgendaSST() {
  const { toast } = useToast()
  const [eventos, setEventos] = useState<AgendaEvento[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'publicados' | 'pendentes' | 'recusados'>('publicados')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editando, setEditando] = useState<AgendaEvento | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [processandoId, setProcessandoId] = useState<string | null>(null)

  async function carregar() {
    setLoading(true)
    try {
      const recs = await pb.collection(COL).getFullList({
        sort: '-created',
        expand: 'submitted_by',
      })
      setEventos(recs.map(mapRecord))
    } catch (err: any) {
      console.error('[AdminAgendaSST] falha ao carregar', err)
      toast({ title: 'Não foi possível carregar a Agenda SST', variant: 'destructive' })
      setEventos([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [])

  const publicados = useMemo(() => eventos.filter((e) => e.status === 'publicado'), [eventos])
  const pendentes = useMemo(() => eventos.filter((e) => e.status === 'pendente'), [eventos])
  const recusados = useMemo(() => eventos.filter((e) => e.status === 'recusado'), [eventos])

  async function salvar(dados: AgendaEventoFormData, imageFile: File | null) {
    setSalvando(true)
    try {
      // Upload via FormData (padrão do projeto, cf. submeter-artigo.ts): o SDK
      // ignora arquivos passados como objeto plano ou como 2º argumento.
      const form = new FormData()
      form.append('title', dados.title)
      form.append('organizer', dados.organizer)
      form.append('type', dados.type)
      form.append('start_date', dados.start_date)
      form.append('end_date', dados.end_date || '')
      form.append('mode', dados.mode)
      form.append('city', dados.city)
      form.append('uf', dados.uf)
      form.append('venue', dados.venue)
      form.append('link', dados.link)
      form.append('price', dados.price)
      form.append('description', dados.description)
      form.append('featured', String(dados.featured))
      form.append('status', dados.status)
      form.append('contact_email', dados.contact_email)
      if (imageFile) form.append('image', imageFile)
      let rec
      if (editando) {
        rec = await pb.collection(COL).update(editando.id, form)
      } else {
        rec = await pb.collection(COL).create(form)
      }
      setEventos((prev) => {
        const mapeado = mapRecord(rec)
        const idx = prev.findIndex((p) => p.id === mapeado.id)
        if (idx >= 0) {
          const nova = [...prev]
          nova[idx] = mapeado
          return nova
        }
        return [mapeado, ...prev]
      })
      toast({ title: editando ? 'Evento atualizado' : 'Evento criado' })
      setDialogOpen(false)
      setEditando(null)
    } catch (err: any) {
      console.error('[AdminAgendaSST] falha ao salvar', err)
      toast({
        title: 'Erro ao salvar evento',
        description: err?.response?.data
          ? Object.values(err.response.data).flat().join(' · ')
          : 'Tente novamente',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  async function mudarStatus(ev: AgendaEvento, status: Status) {
    setProcessandoId(ev.id)
    try {
      const rec = await pb.collection(COL).update(ev.id, { status })
      setEventos((prev) => prev.map((p) => (p.id === ev.id ? mapRecord(rec) : p)))
      toast({
        title:
          status === 'publicado'
            ? 'Evento publicado'
            : status === 'recusado'
              ? 'Sugestão recusada'
              : 'Movido para pendentes',
      })
    } catch (err: any) {
      console.error('[AdminAgendaSST] falha ao mudar status', err)
      toast({ title: 'Erro ao atualizar status', variant: 'destructive' })
    } finally {
      setProcessandoId(null)
    }
  }

  async function excluir(ev: AgendaEvento) {
    if (!window.confirm(`Excluir "${ev.title}"? Esta ação não pode ser desfeita.`)) return
    setProcessandoId(ev.id)
    try {
      await pb.collection(COL).delete(ev.id)
      setEventos((prev) => prev.filter((p) => p.id !== ev.id))
      toast({ title: 'Evento excluído' })
    } catch (err: any) {
      console.error('[AdminAgendaSST] falha ao excluir', err)
      toast({ title: 'Erro ao excluir evento', variant: 'destructive' })
    } finally {
      setProcessandoId(null)
    }
  }

  function abrirNovo() {
    setEditando(null)
    setDialogOpen(true)
  }
  function abrirEdicao(ev: AgendaEvento) {
    setEditando(ev)
    setDialogOpen(true)
  }

  const tabs: {
    key: 'publicados' | 'pendentes' | 'recusados'
    label: string
    lista: AgendaEvento[]
  }[] = [
    { key: 'publicados', label: 'Publicados', lista: publicados },
    { key: 'pendentes', label: 'Sugestões pendentes', lista: pendentes },
    { key: 'recusados', label: 'Recusados', lista: recusados },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Agenda SST</h1>
          <p className="text-sm text-muted-foreground">
            Calendário de eventos de SST do setor — sugestões dos assinantes e eventos editoriais.
          </p>
        </div>
        <Button onClick={abrirNovo}>
          <Plus className="mr-2 h-4 w-4" /> Novo evento
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          {tabs.map((t) => (
            <TabsTrigger key={t.key} value={t.key} className="gap-2">
              {t.label}
              {t.key === 'pendentes' && pendentes.length > 0 && (
                <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
                  {pendentes.length}
                </Badge>
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        {tabs.map((t) => (
          <TabsContent key={t.key} value={t.key} className="mt-4 space-y-3">
            {loading ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Carregando…
              </div>
            ) : t.lista.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  Nenhum evento nesta lista.
                </CardContent>
              </Card>
            ) : (
              t.lista.map((ev) => (
                <LinhaEvento
                  key={ev.id}
                  ev={ev}
                  tab={t.key}
                  onEdit={abrirEdicao}
                  onDelete={excluir}
                  onStatus={mudarStatus}
                  processando={processandoId === ev.id}
                />
              ))
            )}
          </TabsContent>
        ))}
      </Tabs>

      <AgendaEventoFormDialog
        open={dialogOpen}
        onOpenChange={(o) => {
          setDialogOpen(o)
          if (!o) setEditando(null)
        }}
        evento={editando}
        onSave={salvar}
        saving={salvando}
      />
    </div>
  )
}

function LinhaEvento({
  ev,
  tab,
  onEdit,
  onDelete,
  onStatus,
  processando,
}: {
  ev: AgendaEvento
  tab: 'publicados' | 'pendentes' | 'recusados'
  onEdit: (ev: AgendaEvento) => void
  onDelete: (ev: AgendaEvento) => void
  onStatus: (ev: AgendaEvento, s: Status) => void
  processando: boolean
}) {
  const local = ev.mode === 'Online' ? 'Online' : [ev.city, ev.uf].filter(Boolean).join(' - ')
  return (
    <Card>
      <CardContent className="flex flex-wrap items-start justify-between gap-3 py-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{ev.title}</span>
            {ev.type && <Badge variant="secondary">{ev.type}</Badge>}
            {ev.featured && (
              <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Destaque</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" />
              {fmtData(ev.start_date)}
              {ev.end_date ? ` até ${fmtData(ev.end_date)}` : ''}
            </span>
            {local && (
              <span className="inline-flex items-center gap-1">
                {ev.mode === 'Online' ? (
                  <Globe className="h-3.5 w-3.5" />
                ) : (
                  <MapPin className="h-3.5 w-3.5" />
                )}
                {local}
                {ev.mode && ev.mode !== 'Online' ? ` (${ev.mode})` : ''}
              </span>
            )}
            {ev.organizer && <span>por {ev.organizer}</span>}
            {ev.expand?.submitted_by && (
              <span>
                sugerido por {ev.expand.submitted_by.name || ev.expand.submitted_by.email}
              </span>
            )}
          </div>
          {tab === 'pendentes' && (ev.description || ev.contact_email) && (
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {[ev.description, ev.contact_email && `Contato: ${ev.contact_email}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {processando && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          {tab === 'pendentes' && (
            <>
              <Button size="sm" onClick={() => onStatus(ev, 'publicado')} disabled={processando}>
                <Check className="mr-1 h-4 w-4" /> Publicar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onStatus(ev, 'recusado')}
                disabled={processando}
              >
                <X className="mr-1 h-4 w-4" /> Recusar
              </Button>
            </>
          )}
          {(tab === 'publicados' || tab === 'recusados') && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onStatus(ev, 'pendente')}
              disabled={processando}
            >
              Voltar p/ pendente
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onEdit(ev)}
            disabled={processando}
            aria-label={`Editar ${ev.title}`}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onDelete(ev)}
            disabled={processando}
            aria-label={`Excluir ${ev.title}`}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
