import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { extrairMensagemErro } from '@/services/mentorias-admin'
import type { Mentorship, MentorshipSlot } from '@/types'

// ---------------------------------------------------------------------------
// ABA "DISPONIBILIDADE" da tela única Mentores (admin).
// Backend: mentorship_admin_slots.js →
//   POST /backend/v1/admin/mentorias/gerar-recorrencia  (recorrência semanal)
//   GET  /backend/v1/admin/mentorias/slots?mentorship_id=&mes=  (lista c/ status)
// Horário avulso: cria slot individual direto na coleção (admin tem permissão).
// Fuso: Brasília (UTC-3 fixo) — mesma convenção do painel existente.
// ---------------------------------------------------------------------------

const DIAS = [
  { v: 1, l: 'Seg' },
  { v: 2, l: 'Ter' },
  { v: 3, l: 'Qua' },
  { v: 4, l: 'Qui' },
  { v: 5, l: 'Sex' },
  { v: 6, l: 'Sáb' },
  { v: 0, l: 'Dom' },
]

function hojeSp(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function spParaUtcIso(dia: string, hhmm: string): string {
  const [a, m, d] = dia.split('-').map(Number)
  const [hh, mm] = hhmm.split(':').map(Number)
  return new Date(Date.UTC(a, m - 1, d, hh, mm, 0) - 3 * 3600 * 1000).toISOString()
}

function horaDe(iso: string): string {
  try {
    return new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(11, 16)
  } catch (_) {
    return ''
  }
}

function dataDe(iso: string): string {
  try {
    return new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(0, 10)
  } catch (_) {
    return ''
  }
}

function addMinutos(hhmm: string, minutos: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  const total = h * 60 + m + minutos
  const hh = Math.floor(total / 60) % 24
  const mm = total % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

interface SlotApi {
  id: string
  start_at: string
  end_at: string
  status: string
}

interface Props {
  mentorId: string
  mentoria: (Mentorship & { price_subscriber?: number }) | null
}

export default function MentorDisponibilidadeTab({ mentoria }: Props) {
  const { toast } = useToast()
  const [slots, setSlots] = useState<SlotApi[]>([])
  const [loading, setLoading] = useState(false)
  const [salvando, setSalvando] = useState(false)

  // --- avulso ---
  const [avulsoData, setAvulsoData] = useState(hojeSp())
  const [avulsoHora, setAvulsoHora] = useState('19:00')

  // --- recorrência ---
  const [dias, setDias] = useState<number[]>([])
  const [horariosTexto, setHorariosTexto] = useState('19:00')
  const horarios = useMemo(
    () =>
      horariosTexto
        .split(/[,;\n]/)
        .map((t) => t.trim())
        .filter((t) => /^\d{1,2}:\d{2}$/.test(t)),
    [horariosTexto],
  )
  const [de, setDe] = useState(hojeSp())
  const [ate, setAte] = useState(() => {
    const d = new Date(Date.now() + 30 * 86400000)
    return d.toISOString().slice(0, 10)
  })

  const sessionMinutes = Math.max(15, Number(mentoria?.session_minutes) || 60)

  const carregar = useCallback(async () => {
    if (!mentoria?.id) return
    setLoading(true)
    try {
      const res = await pb.send<{ ok: boolean; slots: SlotApi[] }>(
        `/backend/v1/admin/mentorias/slots?mentorship_id=${mentoria.id}`,
        { method: 'GET' },
      )
      setSlots(res.slots || [])
    } catch (err) {
      toast({
        title: 'Erro ao carregar horários',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [mentoria?.id, toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function criarAvulso() {
    if (!mentoria?.id) return
    setSalvando(true)
    try {
      await pb.collection('mentorship_slots').create({
        mentorship: mentoria.id,
        mentor: mentoria.mentor || undefined,
        start_at: spParaUtcIso(avulsoData, avulsoHora),
        end_at: spParaUtcIso(avulsoData, addMinutos(avulsoHora, sessionMinutes)),
        status: 'livre',
      })
      toast({ title: 'Horário avulso criado' })
      await carregar()
    } catch (err) {
      toast({
        title: 'Erro ao criar horário',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  async function gerarRecorrencia() {
    if (!mentoria?.id) return
    if (dias.length === 0 || horarios.length === 0) {
      toast({
        title: 'Selecione dias e horários',
        description: 'Marque ao menos um dia da semana e mantenha ao menos um horário.',
        variant: 'destructive',
      })
      return
    }
    if (ate < de) {
      toast({
        title: 'Período inválido',
        description: 'A data final deve ser depois da inicial.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      const res = await pb.send<{
        ok: boolean
        criados: number
        ignorados: number
      }>('/backend/v1/admin/mentorias/gerar-recorrencia', {
        method: 'POST',
        body: { mentorship_id: mentoria.id, dias, horarios, de, ate },
      })
      toast({
        title: 'Recorrência gerada',
        description: `${res.criados} horário(s) criado(s), ${res.ignorados} já existente(s) mantido(s).`,
      })
      await carregar()
    } catch (err) {
      toast({
        title: 'Erro ao gerar recorrência',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const ordenados = useMemo(
    () => slots.slice().sort((a, b) => a.start_at.localeCompare(b.start_at)),
    [slots],
  )

  const CORES: Record<string, string> = {
    livre: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    reservado: 'bg-amber-100 text-amber-900 border-amber-300',
    vendido: 'bg-rose-100 text-rose-900 border-rose-300',
    bloqueado: 'bg-muted text-muted-foreground border-border',
  }

  return (
    <div className="space-y-4">
      {/* --- horário avulso --- */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Horário avulso</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="avulso-data">Data</Label>
              <Input
                id="avulso-data"
                type="date"
                value={avulsoData}
                onChange={(e) => setAvulsoData(e.target.value)}
                className="w-44"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="avulso-hora">Hora (Brasília)</Label>
              <Input
                id="avulso-hora"
                type="time"
                value={avulsoHora}
                onChange={(e) => setAvulsoHora(e.target.value)}
                className="w-28"
              />
            </div>
            <Button onClick={criarAvulso} disabled={salvando || !mentoria}>
              Adicionar
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Sessão de {sessionMinutes} min — o fim é calculado automaticamente.
          </p>
        </CardContent>
      </Card>

      {/* --- recorrência semanal --- */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Recorrência semanal</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Dias da semana</Label>
            <div className="flex flex-wrap gap-3">
              {DIAS.map((d) => (
                <label key={d.v} className="flex items-center gap-1.5 text-sm">
                  <Checkbox
                    checked={dias.includes(d.v)}
                    onCheckedChange={(c) =>
                      setDias((prev) => (c ? [...prev, d.v] : prev.filter((x) => x !== d.v)))
                    }
                  />
                  {d.l}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="rec-horarios">Horários</Label>
            <Input
              id="rec-horarios"
              placeholder="19:00, 20:00"
              value={horariosTexto}
              onChange={(e) => setHorariosTexto(e.target.value)}
              className="max-w-xs"
            />
            <p className="text-xs text-muted-foreground">Separe por vírgula — ex.: 19:00, 20:00.</p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rec-de">De</Label>
              <Input
                id="rec-de"
                type="date"
                value={de}
                onChange={(e) => setDe(e.target.value)}
                className="w-44"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rec-ate">Até</Label>
              <Input
                id="rec-ate"
                type="date"
                value={ate}
                onChange={(e) => setAte(e.target.value)}
                className="w-44"
              />
            </div>
            <Button
              onClick={gerarRecorrencia}
              disabled={salvando || !mentoria || horarios.length === 0}
            >
              {salvando ? 'Gerando…' : 'Gerar horários'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Horários que já existem no mesmo dia/hora são mantidos como estão (nunca duplicados nem
            alterados).
          </p>
        </CardContent>
      </Card>

      {/* --- lista de slots --- */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Horários gerados</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : ordenados.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum horário gerado ainda para esta mentoria.
            </p>
          ) : (
            <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
              {ordenados.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-md border px-3 py-1.5 text-sm"
                >
                  <span>
                    {dataDe(s.start_at).split('-').reverse().join('/')} às {horaDe(s.start_at)} –{' '}
                    {horaDe(s.end_at)}
                  </span>
                  <Badge className={CORES[s.status] || ''} variant="outline">
                    {s.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
