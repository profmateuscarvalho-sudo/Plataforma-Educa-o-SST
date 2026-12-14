/**
 * Editor simples de TOC (lista título + página) com reordenar — o valor é
 * gravado no campo json `toc` de magazines: [{ title, page }].
 */

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'

export interface TocEntry {
  title: string
  page: number
}

interface Props {
  value: TocEntry[]
  onChange: (v: TocEntry[]) => void
}

export function MagazineTocEditor({ value, onChange }: Props) {
  const [newTitle, setNewTitle] = useState('')
  const [newPage, setNewPage] = useState('')

  const addEntry = () => {
    const page = parseInt(newPage, 10)
    if (!newTitle.trim() || !Number.isFinite(page) || page < 1) return
    onChange([...value, { title: newTitle.trim(), page }])
    setNewTitle('')
    setNewPage('')
  }

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= value.length) return
    const next = [...value]
    const [item] = next.splice(i, 1)
    next.splice(j, 0, item)
    onChange(next)
  }

  const remove = (i: number) => onChange(value.filter((_, j) => j !== i))

  const update = (i: number, patch: Partial<TocEntry>) => {
    const next = [...value]
    next[i] = { ...next[i], ...patch }
    onChange(next)
  }

  return (
    <div className="space-y-2">
      <Label>Sumário (TOC)</Label>
      {value.length > 0 && (
        <ul className="space-y-1">
          {value.map((t, i) => (
            <li key={i} className="flex items-center gap-1">
              <Input
                value={t.title}
                onChange={(e) => update(i, { title: e.target.value })}
                aria-label={`Título do item ${i + 1} do sumário`}
                className="h-8 text-xs"
              />
              <Input
                type="number"
                min={1}
                value={String(t.page)}
                onChange={(e) => update(i, { page: parseInt(e.target.value, 10) || 1 })}
                aria-label={`Página do item ${i + 1} do sumário`}
                className="h-8 text-xs w-16"
                inputMode="numeric"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title="Mover para cima"
                aria-label={`Mover item ${i + 1} para cima`}
                onClick={() => move(i, -1)}
                disabled={i === 0}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title="Mover para baixo"
                aria-label={`Mover item ${i + 1} para baixo`}
                onClick={() => move(i, 1)}
                disabled={i === value.length - 1}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-red-600"
                title="Remover item"
                aria-label={`Remover item ${i + 1} do sumário`}
                onClick={() => remove(i)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-1">
        <div className="flex-1">
          <Label htmlFor="toc_new_title" className="text-[11px] text-slate-500">
            Título do item
          </Label>
          <Input
            id="toc_new_title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Ex: Editorial"
            className="h-8 text-xs"
          />
        </div>
        <div className="w-16">
          <Label htmlFor="toc_new_page" className="text-[11px] text-slate-500">
            Página
          </Label>
          <Input
            id="toc_new_page"
            type="number"
            min={1}
            value={newPage}
            onChange={(e) => setNewPage(e.target.value)}
            className="h-8 text-xs"
            inputMode="numeric"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8"
          onClick={addEntry}
          disabled={!newTitle.trim() || !(parseInt(newPage, 10) >= 1)}
        >
          <Plus className="w-3.5 h-3.5 mr-1" /> Adicionar
        </Button>
      </div>
    </div>
  )
}
