// Aba "Interessados" do Admin › Mentores (mentor selecionado): lista as pessoas
// que registraram interesse na mentoria deste mentor, via GET
// /backend/v1/admin/mentorias/interessados?mentorship={id}. Colunas: nome,
// e-mail, WhatsApp, data do interesse e avisado em. Exportação CSV no cliente
// (o backend não tem rota de export para esta listagem).
import { useCallback, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { extrairMensagemErro } from '@/services/mentorias-admin'

// A rota do hook devolve o id e o nome da mentoria junto com os interessados.
export interface InterressadoItem {
  id: string
  name: string
  email: string
  whatsapp?: string
  created: string
  notified_at?: string
  mentorship?: string
  mentorship_title?: string
}

interface InteressadosTabProps {
  /** Id da mentoria do mentor selecionado (a rota exige ?mentorship=). */
  mentoriaId: string | null
  /** Título da mentoria (fallback quando a rota não devolve mentorship_title). */
  mentoriaTitulo?: string
}

const COLUNAS_CSV = ['Nome', 'E-mail', 'WhatsApp', 'Data do interesse', 'Avisado em'] as const

/** Data ISO (ou vazio) → "dd/mm/aaaa hh:mm" horário local; vazio → "—". */
function formatarData(valor?: string): string {
  if (!valor) return '—'
  const d = new Date(valor)
  if (Number.isNaN(d.getTime())) return valor
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Célula CSV: sempre entre aspas, com aspas internas dobradas (""). */
function celulaCsv(valor: string): string {
  return `"${(valor || '').replace(/"/g, '""')}"`
}

export function InteressadosTab({ mentoriaId, mentoriaTitulo }: InteressadosTabProps) {
  const { toast } = useToast()
  const [itens, setItens] = useState<InterressadoItem[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    if (!mentoriaId) {
      setItens([])
      setLoading(false)
      return
    }
    setLoading(true)
    setErro('')
    try {
      const res = await pb.send<{ items?: InterressadoItem[] }>(
        `/backend/v1/admin/mentorias/interessados?mentorship=${encodeURIComponent(mentoriaId)}`,
        { method: 'GET' },
      )
      setItens(res.items || [])
    } catch (err) {
      setErro(extrairMensagemErro(err))
      setItens([])
    } finally {
      setLoading(false)
    }
  }, [mentoriaId])

  useEffect(() => {
    carregar()
  }, [carregar])

  function exportarCsv() {
    const linhas = [
      COLUNAS_CSV.join(';'),
      ...itens.map((i) =>
        [
          i.name || '',
          i.email || '',
          i.whatsapp || '',
          formatarData(i.created),
          formatarData(i.notified_at),
        ]
          .map(celulaCsv)
          .join(';'),
      ),
    ]
    // BOM \uFEFF para o Excel abrir o CSV acentuado corretamente.
    const blob = new Blob(['\uFEFF' + linhas.join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `interessados-${mentoriaId}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast({ title: 'CSV exportado' })
  }

  if (!mentoriaId) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Nenhuma mentoria vinculada a este mentor — os interessados aparecem aqui quando a mentoria
          está vinculada na aba “Sessão”.
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              Interessados {mentoriaTitulo ? `— ${mentoriaTitulo}` : ''}
            </p>
            <p className="text-xs text-muted-foreground">
              Pessoas que pediram aviso de novas datas. A coluna “Avisado em” mostra quando o e-mail
              de novas datas foi enviado.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={exportarCsv} disabled={itens.length === 0}>
            <Download className="w-4 h-4 mr-1.5" aria-hidden="true" />
            Exportar CSV
          </Button>
        </div>

        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-2/3" />
          </div>
        ) : erro ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            {erro}
            <Button variant="outline" size="sm" className="ml-3" onClick={carregar}>
              Tentar novamente
            </Button>
          </div>
        ) : itens.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum interesse registrado ainda.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-6 px-6">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>WhatsApp</TableHead>
                  <TableHead>Data do interesse</TableHead>
                  <TableHead>Avisado em</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {itens.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-medium break-words">{i.name || '—'}</TableCell>
                    <TableCell className="break-words">{i.email || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{i.whatsapp || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatarData(i.created)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatarData(i.notified_at)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default InteressadosTab
