/**
 * Bloco "Leitor próprio (PDF)" do formulário de edição de revista no admin:
 * preview_pages, toc, upload de PDF (conversão no navegador), capa
 * automática, progresso com tempo estimado, Substituir PDF (confirmação
 * no próprio modal) e o seletor "Leitor desta edição" (reader_source).
 */

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { FileUp, Loader2, RefreshCcw, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { MagazineTocEditor, type TocEntry } from '@/components/admin/MagazineTocEditor'
import {
  openAndValidatePdf,
  SPREAD_WARNING,
  type MagazinePageRecord,
  type ProgressState,
} from '@/lib/magazine-pdf-converter'
import {
  deleteAllMagazinePages,
  fetchExistingPages,
  runConversionPipeline,
} from '@/lib/magazine-page-upload'
import { updateMagazine } from '@/services/magazines'

export interface MagazineReaderSectionProps {
  /** Edição salva (persistida) — seção só aparece para edições existentes. */
  magazine: {
    id: string
    title: string
    preview_pages?: number
    toc?: TocEntry[] | null
    page_count?: number
    page_ratio?: number
    pages_ready?: boolean
    reader_source?: 'fliphtml5' | 'native' | string
    thumbnail?: string
  }
  /** Avisa o pai para recarregar a lista (capa/páginas mudaram). */
  onMagazineChanged: () => void
  /** Guarda o TOC pendente quando a edição ainda não foi salva. */
  onTocChange?: (toc: TocEntry[]) => void
  onPreviewPagesChange?: (n: number) => void
}

const fmtEta = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return `${m}min ${s % 60}s`
}

export function MagazineReaderSection({
  magazine,
  onMagazineChanged,
  onTocChange,
  onPreviewPagesChange,
}: MagazineReaderSectionProps) {
  const [previewPages, setPreviewPages] = useState(String(magazine.preview_pages ?? 6))
  const [toc, setToc] = useState<TocEntry[]>(magazine.toc || [])
  const [pages, setPages] = useState<MagazinePageRecord[]>([])
  const [pdfName, setPdfName] = useState('')
  const [converting, setConverting] = useState(false)
  const [progress, setProgress] = useState<ProgressState | null>(null)
  const [landscapeError, setLandscapeError] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [readerSource, setReaderSource] = useState<'fliphtml5' | 'native'>(
    magazine.reader_source === 'native' ? 'native' : 'fliphtml5',
  )
  const abortRef = useRef(false)
  const docRef = useRef<Awaited<ReturnType<typeof openAndValidatePdf>> | null>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const [savingSource, setSavingSource] = useState(false)

  /** Persiste reader_source imediatamente (campo da edição, não do form do pai). */
  const changeReaderSource = async (v: 'fliphtml5' | 'native') => {
    if (v === readerSource) return
    setReaderSource(v)
    setSavingSource(true)
    try {
      await updateMagazine(magazine.id, { reader_source: v })
      onMagazineChanged()
      toast({
        description: v === 'native' ? 'Leitor próprio ativado.' : 'Leitor FlipHTML5 ativado.',
      })
    } catch (err) {
      console.error(err)
      setReaderSource(readerSource)
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar o leitor da edição.',
        variant: 'destructive',
      })
    } finally {
      setSavingSource(false)
    }
  }

  // beforeunload durante o envio
  useEffect(() => {
    if (!converting) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [converting])

  const loadPages = async () => {
    try {
      const list = await fetchExistingPages(magazine.id)
      setPages(list)
    } catch (err) {
      console.error('Erro ao carregar páginas:', err)
    }
  }

  useEffect(() => {
    loadPages()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [magazine.id])

  const pagesReady = !!magazine.pages_ready
  const canChooseNative = pagesReady

  const startConversion = async (file: File, replace: boolean) => {
    setLandscapeError(false)
    setConverting(true)
    setProgress(null)
    abortRef.current = false
    try {
      const buffer = await file.arrayBuffer()
      const doc = await openAndValidatePdf(buffer)
      docRef.current = doc
      setPdfName(file.name)

      if (replace) {
        const removed = await deleteAllMagazinePages(magazine.id)
        toast({ description: `${removed} página(s) antiga(s) apagada(s).` })
      }

      const existing = replace ? [] : await fetchExistingPages(magazine.id)
      const result = await runConversionPipeline(doc, {
        magazineId: magazine.id,
        existingPages: existing,
        coverNeeded: !magazine.thumbnail,
        onProgress: setProgress,
        shouldAbort: () => abortRef.current,
      })

      const updates: Record<string, unknown> = {
        page_count: result.totalPages,
        page_ratio: result.pageRatio || magazine.page_ratio || 0.72,
        pages_ready: result.convertedPages > 0 && result.failures.length === 0,
        reader_source: 'native',
      }
      if (result.coverBlob) {
        const ext = result.coverBlob.type === 'image/webp' ? 'webp' : 'jpg'
        updates.thumbnail = new File([result.coverBlob], `capa.${ext}`, {
          type: result.coverBlob.type,
        })
      }
      await updateMagazine(magazine.id, updates)

      if (result.aborted) {
        toast({ description: 'Conversão interrompida — as páginas prontas foram mantidas.' })
      } else if (result.failures.length > 0) {
        toast({
          description: `Algumas páginas falharam: ${result.failures.map((f) => f.page_number).join(', ')}. Escolha o PDF novamente para retomar.`,
        })
      } else {
        toast({ description: `Conversão concluída — ${result.convertedPages} página(s) prontas.` })
      }
      await loadPages()
      onMagazineChanged()
    } catch (err) {
      if (err instanceof Error && err.message === SPREAD_WARNING) {
        setLandscapeError(true)
      } else {
        console.error(err)
        toast({
          description: `Erro na conversão: ${err instanceof Error ? err.message : String(err)}`,
        })
      }
    } finally {
      if (docRef.current) {
        docRef.current.destroy().catch(() => {})
        docRef.current = null
      }
      setConverting(false)
      setProgress(null)
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permite re-escolher o mesmo arquivo
    if (!file) return
    if (!magazine.id) {
      toast({
        description: 'Salve a edição primeiro: a conversão do PDF exige uma edição já salva.',
      })
      return
    }
    replaceFileRef.current = file
    setPdfName(file.name)
    const hasPages = pages.length > 0
    if (hasPages) {
      // mesma edição com páginas existentes → confirma substituição no modal
      setReplaceOpen(true)
      return
    }
    await startConversion(file, false)
  }

  const replaceFileRef = useRef<File | null>(null)

  const confirmReplace = async () => {
    setReplaceOpen(false)
    const file = replaceFileRef.current
    if (file) await startConversion(file, true)
  }

  const pct = progress ? Math.round((progress.current / progress.total) * 100) : 0
  const avgMs =
    progress && progress.finishedPages > 0
      ? (Date.now() - progress.startedAt) / progress.finishedPages
      : 0
  const remainingMs = progress ? avgMs * (progress.total - progress.finishedPages) : 0

  return (
    <div className="space-y-4 rounded-lg border p-4 bg-slate-50/60">
      <div>
        <Label className="text-base">Leitor próprio (PDF)</Label>
        <p className="text-xs text-slate-500">
          O PDF é convertido no seu navegador — nunca é enviado ao servidor. Cada página vira uma
          imagem em magazine_pages.
        </p>
      </div>

      {/* preview_pages + TOC */}
      <div className="grid sm:grid-cols-[120px_1fr] gap-4">
        <div>
          <Label htmlFor="preview_pages_input">Páginas de prévia</Label>
          <Input
            id="preview_pages_input"
            name="preview_pages"
            type="number"
            min={1}
            value={previewPages}
            onChange={(e) => {
              setPreviewPages(e.target.value)
              onPreviewPagesChange?.(parseInt(e.target.value, 10) || 0)
            }}
            inputMode="numeric"
            className="mt-1"
          />
        </div>
        <div>
          <MagazineTocEditor
            value={toc}
            onChange={(v) => {
              setToc(v)
              onTocChange?.(v)
            }}
          />
        </div>
      </div>

      {/* PDF picker */}
      <div>
        <Label htmlFor="pdf_input">PDF da edição</Label>
        <div className="flex items-center gap-2 mt-1">
          <Input
            id="pdf_input"
            ref={pdfInputRef}
            type="file"
            accept="application/pdf"
            onChange={handleFileChange}
            disabled={converting}
            className="flex-1"
          />
          {pdfName && <span className="text-xs text-slate-500 truncate max-w-40">{pdfName}</span>}
        </div>
        {landscapeError && (
          <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" /> {SPREAD_WARNING}
          </p>
        )}
      </div>

      {/* progresso */}
      {converting && progress && (
        <div className="space-y-1">
          <Progress value={pct} />
          <p className="text-xs text-slate-600">
            Convertendo e enviando página {progress.current} de {progress.total}…
            {remainingMs > 1000 && <> — tempo estimado restante: {fmtEta(remainingMs)}</>}
          </p>
        </div>
      )}
      {converting && !progress && (
        <p className="text-xs text-slate-600 flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Abrindo PDF…
        </p>
      )}

      {/* estado das páginas */}
      {!converting && pages.length > 0 && (
        <p className="text-xs text-slate-600 flex items-center gap-1.5">
          {pagesReady ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
          )}
          {pages.length} página(s) armazenada(s)
          {pagesReady ? ' — leitor pronto' : ' — conversão incompleta'}
        </p>
      )}

      {/* Substituir PDF */}
      {pages.length > 0 && !converting && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => pdfInputRef.current?.click()}
          className="gap-1.5"
        >
          <RefreshCcw className="w-3.5 h-3.5" /> Substituir PDF
        </Button>
      )}

      {/* Seletor do leitor */}
      <div>
        <Label>Leitor desta edição</Label>
        <RadioGroup
          value={readerSource}
          onValueChange={(v) => {
            if (v === 'native' && !canChooseNative) {
              toast({
                description: 'Converta o PDF (pages_ready) antes de escolher o leitor próprio.',
              })
              return
            }
            changeReaderSource(v as 'fliphtml5' | 'native')
          }}
          className="mt-1 flex gap-4"
        >
          <div className="flex items-center space-x-2">
            <RadioGroupItem
              value="fliphtml5"
              id={`rs_flip_${magazine.id}`}
              disabled={converting || savingSource}
            />
            <Label htmlFor={`rs_flip_${magazine.id}`} className="font-normal cursor-pointer">
              FlipHTML5
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem
              value="native"
              id={`rs_native_${magazine.id}`}
              disabled={converting || savingSource || !canChooseNative}
            />
            <Label
              htmlFor={`rs_native_${magazine.id}`}
              className={cn(
                'font-normal',
                !canChooseNative ? 'text-slate-400 cursor-not-allowed' : 'cursor-pointer',
              )}
            >
              Próprio
            </Label>
          </div>
        </RadioGroup>
        {!canChooseNative && (
          <p className="text-[11px] text-slate-500 mt-1">
            "Próprio" fica disponível quando a conversão das páginas terminar (pages_ready).
          </p>
        )}
      </div>

      {/* Confirmação de substituição (sem alert do navegador) */}
      <Dialog open={replaceOpen} onOpenChange={setReplaceOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Substituir PDF?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">
            Todas as {pages.length} página(s) desta edição serão apagadas e o novo PDF será
            convertido do zero. A capa atual será mantida.
          </p>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setReplaceOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" onClick={confirmReplace}>
              Apagar e converter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
