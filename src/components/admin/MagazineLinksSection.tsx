/**
 * "Links detectados" — lista por página com miniatura, editar URL, testar
 * (nova aba) e remover; e "Adicionar área clicável" desenhando um retângulo
 * sobre a miniatura. Os retângulos ficam em % da página (mesmo formato do
 * campo links de magazine_pages).
 */

import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Trash2, MousePointerClick, ExternalLink, Plus, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'
import { updateMagazinePageLinks } from '@/lib/magazine-page-upload'
import type { MagazinePageRecord, PageLinkRect } from '@/lib/magazine-pdf-converter'

export interface PageWithThumb extends MagazinePageRecord {
  image: string
  width?: number
  height?: number
  thumbUrl: string
}

interface Props {
  pages: PageWithThumb[]
  onLinksChanged: (pageId: string, links: PageLinkRect[]) => void
}

export function MagazineLinksSection({ pages, onLinksChanged }: Props) {
  const [editingPage, setEditingPage] = useState<PageWithThumb | null>(null)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [editingUrl, setEditingUrl] = useState('')
  const [drawMode, setDrawMode] = useState(false)
  const [drawUrl, setDrawUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const drawRef = useRef<HTMLDivElement>(null)
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)

  if (pages.length === 0) return null

  const commitLinks = async (page: PageWithThumb, next: PageLinkRect[]) => {
    setSaving(true)
    try {
      await updateMagazinePageLinks(page.id, next)
      onLinksChanged(page.id, next)
      toastOk('Links da página atualizados.')
    } catch (err) {
      console.error(err)
      toastErr('Erro ao salvar links da página.')
    } finally {
      setSaving(false)
    }
  }

  const startDraw = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !drawRef.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const box = drawRef.current.getBoundingClientRect()
    startRef.current = {
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    }
    setRect({ x: startRef.current.x, y: startRef.current.y, w: 0, h: 0 })
  }
  const moveDraw = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !startRef.current || !drawRef.current) return
    const box = drawRef.current.getBoundingClientRect()
    const cx = ((e.clientX - box.left) / box.width) * 100
    const cy = ((e.clientY - box.top) / box.height) * 100
    const s = startRef.current
    setRect({
      x: Math.min(s.x, cx),
      y: Math.min(s.y, cy),
      w: Math.abs(cx - s.x),
      h: Math.abs(cy - s.y),
    })
  }
  const endDraw = () => {
    startRef.current = null
  }

  const addDrawnLink = async () => {
    if (!editingPage || !rect || rect.w < 0.5 || rect.h < 0.5 || !drawUrl.trim()) {
      toastErr('Desenhe uma área na miniatura e informe a URL.')
      return
    }
    const next = [...(editingPage.links || []), { ...rect, url: drawUrl.trim() }]
    await commitLinks(editingPage, next)
    setDrawMode(false)
    setDrawUrl('')
    setRect(null)
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <MousePointerClick className="w-4 h-4 text-primary" />
        <Label>Links detectados</Label>
        <span className="text-[11px] text-slate-500">
          (das anotações do PDF + áreas criadas manualmente)
        </span>
      </div>
      {pages.length === 0 ? null : (
        <div className="rounded-md border divide-y max-h-72 overflow-y-auto">
          {pages.map((p) => (
            <div key={p.id} className="flex items-center gap-3 p-2">
              <div className="w-10 h-14 bg-slate-100 border rounded overflow-hidden flex-shrink-0">
                <img
                  src={p.thumbUrl}
                  alt={`Página ${p.page_number}`}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-700">
                  Página {p.page_number} · {p.links?.length || 0} link(s)
                </p>
                {p.links && p.links.length > 0 && (
                  <ul className="text-[11px] text-slate-500 truncate">
                    {p.links.slice(0, 2).map((l, i) => (
                      <li key={i} className="truncate">
                        {l.url}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Editar links desta página"
                aria-label={`Editar links da página ${p.page_number}`}
                onClick={() => {
                  setEditingPage(p)
                  setEditingIndex(null)
                  setDrawMode(false)
                  setRect(null)
                }}
              >
                <Pencil className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Editor de links de uma página */}
      <Dialog open={!!editingPage} onOpenChange={(v) => !v && setEditingPage(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Links da página {editingPage?.page_number}</DialogTitle>
          </DialogHeader>
          {editingPage && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                {/* Miniatura com desenho de área */}
                <div>
                  <Label>Miniatura {drawMode ? '(desenhe o retângulo)' : ''}</Label>
                  <div
                    ref={drawRef}
                    className={cn(
                      'relative mt-1 border rounded overflow-hidden select-none touch-none bg-slate-100',
                      drawMode && 'cursor-crosshair',
                    )}
                    style={{ aspectRatio: '3 / 4' }}
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                  >
                    <img
                      src={editingPage.thumbUrl}
                      alt={`Miniatura da página ${editingPage.page_number}`}
                      className="w-full h-full object-cover pointer-events-none"
                      draggable={false}
                    />
                    {rect && (
                      <div
                        className="absolute border-2 border-primary bg-primary/20 pointer-events-none"
                        style={{
                          left: `${rect.x}%`,
                          top: `${rect.y}%`,
                          width: `${rect.w}%`,
                          height: `${rect.h}%`,
                        }}
                      />
                    )}
                  </div>
                  <Button
                    type="button"
                    variant={drawMode ? 'default' : 'outline'}
                    size="sm"
                    className="mt-2 w-full"
                    onClick={() => {
                      setDrawMode((v) => !v)
                      setRect(null)
                    }}
                  >
                    <Plus className="w-4 h-4 mr-1" />
                    {drawMode ? 'Concluir desenho' : 'Adicionar área clicável'}
                  </Button>
                  {drawMode && (
                    <div className="mt-2 space-y-2">
                      <div>
                        <Label htmlFor="link_url_input">URL da área</Label>
                        <Input
                          id="link_url_input"
                          type="url"
                          value={drawUrl}
                          onChange={(e) => setDrawUrl(e.target.value)}
                          placeholder="https://..."
                        />
                      </div>
                      <Button type="button" size="sm" className="w-full" onClick={addDrawnLink}>
                        Salvar área
                      </Button>
                    </div>
                  )}
                </div>

                {/* Lista de links */}
                <div className="space-y-2">
                  <Label>Links desta página</Label>
                  {(editingPage.links || []).length === 0 && (
                    <p className="text-xs text-slate-500">Nenhum link detectado nesta página.</p>
                  )}
                  {(editingPage.links || []).map((l, i) => (
                    <div key={i} className="flex items-center gap-1">
                      <Input
                        value={l.url}
                        onChange={(e) => {
                          const next = [...(editingPage.links || [])]
                          next[i] = { ...l, url: e.target.value }
                          onLinksChanged(editingPage.id, next)
                        }}
                        onBlur={() => commitLinks(editingPage, editingPage.links || [])}
                        aria-label={`URL do link ${i + 1}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Testar em nova aba"
                        aria-label={`Testar link ${i + 1} em nova aba`}
                        onClick={() => window.open(l.url, '_blank', 'noopener,noreferrer')}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-red-600"
                        title="Remover link"
                        aria-label={`Remover link ${i + 1}`}
                        onClick={async () => {
                          const next = (editingPage.links || []).filter((_, j) => j !== i)
                          await commitLinks(editingPage, next)
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                  {editingIndex !== null && (
                    <p className="text-xs text-slate-400">Editando link {editingIndex + 1}</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

const toastOk = (description: string) => toast({ title: 'Sucesso', description })
const toastErr = (description: string) =>
  toast({ title: 'Erro', description, variant: 'destructive' })
