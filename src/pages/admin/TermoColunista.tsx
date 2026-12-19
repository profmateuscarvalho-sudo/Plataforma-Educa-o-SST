import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, FileText, Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  getTermoColunista,
  salvarTermoColunista,
  type EstadoTermoAdmin,
} from '@/services/termo-colunista'

// ---------------------------------------------------------------------------
// ADMIN > Configurações > Termo do Colunista.
// Upload do PDF do termo de colaboração: grava o arquivo em app_settings
// (campo columnist_term_pdf, migração 0194) e mostra o link para conferir.
// ---------------------------------------------------------------------------

export default function TermoColunista() {
  const { toast } = useToast()
  const [estado, setEstado] = useState<EstadoTermoAdmin | null>(null)
  const [salvando, setSalvando] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)

  const carregar = useCallback(() => {
    getTermoColunista()
      .then(setEstado)
      .catch(() => {
        toast({
          title: 'Erro',
          description: 'Não foi possível carregar o termo atual.',
          variant: 'destructive',
        })
      })
  }, [toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  const onArquivo = (f: File | null) => {
    if (!f) return
    if (f.type !== 'application/pdf') {
      toast({
        title: 'Arquivo inválido',
        description: 'Envie um arquivo PDF.',
        variant: 'destructive',
      })
      return
    }
    if (f.size > 20 * 1024 * 1024) {
      toast({
        title: 'Arquivo muito grande',
        description: 'O PDF do termo deve ter no máximo 20 MB.',
        variant: 'destructive',
      })
      return
    }
    setArquivo(f)
  }

  const salvar = async () => {
    if (!arquivo) return
    setSalvando(true)
    try {
      const novo = await salvarTermoColunista(arquivo)
      setEstado(novo)
      setArquivo(null)
      if (inputRef.current) inputRef.current.value = ''
      toast({ title: 'Termo salvo com sucesso' })
    } catch {
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar o PDF do termo.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Termo do Colunista</h2>
        <p className="mt-1 text-muted-foreground">
          PDF exibido na página "Minha coluna" para o colunista ler e aceitar antes de publicar.
        </p>
      </div>

      <Card>
        <CardContent className="p-6 space-y-6">
          {estado?.pdfUrl ? (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/40 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="h-5 w-5 text-slate-400 shrink-0" aria-hidden />
                <span className="text-sm text-slate-700 truncate">Termo atual (PDF)</span>
              </div>
              <a
                href={estado.pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-4 py-1.5 text-xs font-medium text-white hover:bg-secondary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
              >
                Abrir <ExternalLink className="h-3 w-3 opacity-70" aria-hidden />
              </a>
            </div>
          ) : (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Nenhum PDF enviado ainda. O link "Abrir o termo (PDF)" fica oculto até você enviar o
              arquivo.
            </p>
          )}

          <div className="space-y-2">
            <Label htmlFor="termo-pdf">Novo PDF do termo</Label>
            <Input
              ref={inputRef}
              id="termo-pdf"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => onArquivo(e.target.files?.[0] ?? null)}
            />
            <p className="text-xs text-muted-foreground">
              Somente PDF, até 20 MB. Enviar um novo substitui o anterior.
            </p>
          </div>

          {arquivo && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border p-4">
              <div className="flex items-center gap-2 min-w-0 text-sm text-slate-700">
                <Check className="h-4 w-4 text-green-600 shrink-0" aria-hidden />
                <span className="truncate">{arquivo.name}</span>
              </div>
              <Button onClick={salvar} disabled={salvando}>
                {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                Salvar termo
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
