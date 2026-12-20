// Dialog de formulário da Agenda SST (admin): TODOS os campos da sst_agenda.
import { useEffect, useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { AgendaEvento } from '@/pages/admin/AgendaSST'
import pb from '@/lib/pocketbase/client'

const TIPOS = [
  'Congresso',
  'Feira',
  'Seminário',
  'Workshop',
  'Webinar ou live',
  'Curso',
  'Campanha ou data comemorativa',
  'Outro',
]
const MODOS = ['Presencial', 'Online', 'Híbrido']
const PRECOS = ['Gratuito', 'Pago']
const STATUS: AgendaEvento['status'][] = ['pendente', 'publicado', 'recusado']
const UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
]

export type AgendaEventoFormData = {
  title: string
  organizer: string
  type: string
  start_date: string
  end_date: string
  mode: string
  city: string
  uf: string
  venue: string
  link: string
  price: string
  description: string
  featured: boolean
  status: AgendaEvento['status']
  contact_email: string
}

function paraInputDate(iso: string) {
  if (!iso) return ''
  return iso.slice(0, 10)
}

function formDataDe(ev: AgendaEvento | null): AgendaEventoFormData {
  if (!ev) {
    return {
      title: '',
      organizer: '',
      type: '',
      start_date: '',
      end_date: '',
      mode: 'Presencial',
      city: '',
      uf: '',
      venue: '',
      link: '',
      price: 'Gratuito',
      description: '',
      featured: false,
      status: 'publicado',
      contact_email: '',
    }
  }
  return {
    title: ev.title,
    organizer: ev.organizer,
    type: ev.type,
    start_date: paraInputDate(ev.start_date),
    end_date: paraInputDate(ev.end_date),
    mode: ev.mode || 'Presencial',
    city: ev.city,
    uf: ev.uf,
    venue: ev.venue,
    link: ev.link,
    price: ev.price || 'Gratuito',
    description: ev.description,
    featured: ev.featured,
    status: ev.status,
    contact_email: ev.contact_email,
  }
}

export function AgendaEventoFormDialog({
  open,
  onOpenChange,
  evento,
  onSave,
  saving,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  evento: AgendaEvento | null
  onSave: (dados: AgendaEventoFormData, imageFile: File | null) => void
  saving: boolean
}) {
  const [form, setForm] = useState<AgendaEventoFormData>(formDataDe(null))
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [erroTitulo, setErroTitulo] = useState('')
  const [erroData, setErroData] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setForm(formDataDe(evento))
      setImageFile(null)
      setErroTitulo('')
      setErroData('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }, [open, evento])

  function set<K extends keyof AgendaEventoFormData>(k: K, v: AgendaEventoFormData[K]) {
    setForm((f) => ({ ...f, [k]: v }))
  }

  function submeter() {
    let ok = true
    if (!form.title.trim()) {
      setErroTitulo('Informe o título do evento')
      ok = false
    } else setErroTitulo('')
    if (!form.start_date) {
      setErroData('Informe a data de início')
      ok = false
    } else setErroData('')
    if (!ok) return
    onSave({ ...form, title: form.title.trim(), organizer: form.organizer.trim() }, imageFile)
  }

  const imageURL = evento?.image
    ? pb.files.getUrl(evento as any, evento.image, { thumb: '200x200' })
    : ''

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{evento ? 'Editar evento' : 'Novo evento'}</DialogTitle>
          <DialogDescription>
            Campos da Agenda SST. Eventos marcados como publicados aparecem para todos os
            visitantes.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ev-title">Título *</Label>
            <Input
              id="ev-title"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              maxLength={300}
              autoComplete="off"
            />
            {erroTitulo && <p className="text-xs text-destructive">{erroTitulo}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-organizer">Organizador</Label>
            <Input
              id="ev-organizer"
              value={form.organizer}
              onChange={(e) => set('organizer', e.target.value)}
              maxLength={200}
              autoComplete="off"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-type">Tipo</Label>
            <Select value={form.type} onValueChange={(v) => set('type', v)}>
              <SelectTrigger id="ev-type">
                <SelectValue placeholder="Selecione o tipo" />
              </SelectTrigger>
              <SelectContent>
                {TIPOS.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-start">Data de início *</Label>
            <Input
              id="ev-start"
              type="date"
              value={form.start_date}
              onChange={(e) => set('start_date', e.target.value)}
            />
            {erroData && <p className="text-xs text-destructive">{erroData}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-end">Data de fim (opcional)</Label>
            <Input
              id="ev-end"
              type="date"
              value={form.end_date}
              onChange={(e) => set('end_date', e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-mode">Modalidade</Label>
            <Select value={form.mode} onValueChange={(v) => set('mode', v)}>
              <SelectTrigger id="ev-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODOS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-price">Preço</Label>
            <Select value={form.price} onValueChange={(v) => set('price', v)}>
              <SelectTrigger id="ev-price">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRECOS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {form.mode !== 'Online' && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="ev-city">Cidade</Label>
                <Input
                  id="ev-city"
                  value={form.city}
                  onChange={(e) => set('city', e.target.value)}
                  maxLength={120}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ev-uf">UF</Label>
                <Select value={form.uf} onValueChange={(v) => set('uf', v)}>
                  <SelectTrigger id="ev-uf">
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {UFS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="ev-venue">Local (venue)</Label>
                <Input
                  id="ev-venue"
                  value={form.venue}
                  onChange={(e) => set('venue', e.target.value)}
                  maxLength={300}
                  autoComplete="off"
                />
              </div>
            </>
          )}

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ev-link">Link de informações / inscrição</Label>
            <Input
              id="ev-link"
              type="url"
              inputMode="url"
              value={form.link}
              onChange={(e) => set('link', e.target.value)}
              placeholder="https://…"
              autoComplete="off"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ev-contact">E-mail de contato</Label>
            <Input
              id="ev-contact"
              type="email"
              value={form.contact_email}
              onChange={(e) => set('contact_email', e.target.value)}
              autoComplete="off"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ev-desc">Descrição ({form.description.length}/1000)</Label>
            <Textarea
              id="ev-desc"
              value={form.description}
              onChange={(e) => set('description', e.target.value.slice(0, 1000))}
              rows={4}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ev-image">Imagem (opcional)</Label>
            <Input
              id="ev-image"
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
            />
            {(imageFile || imageURL) && (
              <img
                src={imageFile ? URL.createObjectURL(imageFile) : imageURL}
                alt="Pré-visualização da imagem do evento"
                width={64}
                height={64}
                className="mt-1 h-16 w-16 rounded object-cover"
              />
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select
              value={form.status}
              onValueChange={(v) => set('status', v as AgendaEvento['status'])}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch
              id="ev-featured"
              checked={form.featured}
              onCheckedChange={(c) => set('featured', c)}
            />
            <Label htmlFor="ev-featured">Evento em destaque</Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={submeter} disabled={saving}>
            {saving ? 'Salvando…' : evento ? 'Salvar alterações' : 'Criar evento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
