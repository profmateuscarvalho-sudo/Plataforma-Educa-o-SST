import { useCallback, useEffect, useState } from 'react'
import { Eye, Loader2, Newspaper } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { statusClasse, statusLabel, dataCurta } from '@/components/admin/colunista-status'
import { errMessage } from '@/services/admin-colunistas'
import { TODOS_STATUS, listarArtigosAdmin, type ArtigoAdmin } from '@/services/admin-artigos'
import type { ColunistaAdmin } from '@/services/admin-colunistas'
import ArtigoAdminDetalhe from '@/components/admin/ArtigoAdminDetalhe'

// ---------------------------------------------------------------------------
// Aba "Artigos" do admin de colunistas (passo 4B). Lista os artigos de
// column_articles (mais recentes primeiro), com filtros de status e colunista.
// Rascunhos NÃO aparecem por padrão — o checkbox "Mostrar rascunhos" os traz.
// Clicar num artigo abre a leitura + painel editorial (ArtigoAdminDetalhe).
// ---------------------------------------------------------------------------

type Props = {
  colunistas: ColunistaAdmin[]
}

export default function ArtigosTab({ colunistas }: Props) {
  const [statusFiltro, setStatusFiltro] = useState('')
  const [autorFiltro, setAutorFiltro] = useState('')
  const [mostrarRascunhos, setMostrarRascunhos] = useState(false)
  const [artigos, setArtigos] = useState<ArtigoAdmin[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)

  const recarregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      setArtigos(await listarArtigosAdmin(statusFiltro, autorFiltro, mostrarRascunhos))
    } catch (err) {
      setErro(errMessage(err))
      setArtigos([])
    } finally {
      setCarregando(false)
    }
  }, [statusFiltro, autorFiltro, mostrarRascunhos])

  useEffect(() => {
    recarregar()
  }, [recarregar])

  if (aberto) {
    return (
      <ArtigoAdminDetalhe
        artigoId={aberto}
        onVoltar={() => setAberto(null)}
        onAtualizado={recarregar}
      />
    )
  }

  return (
    <div className="space-y-5">
      {/* Filtros */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="filtro-status">Status</Label>
          <Select
            value={statusFiltro || 'todos'}
            onValueChange={(v) => setStatusFiltro(v === 'todos' ? '' : v)}
          >
            <SelectTrigger id="filtro-status" className="w-56">
              <SelectValue placeholder="Todos os status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os status</SelectItem>
              {TODOS_STATUS.map((s) => (
                <SelectItem key={s} value={s}>
                  {statusLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="filtro-autor">Colunista</Label>
          <Select
            value={autorFiltro || 'todos'}
            onValueChange={(v) => setAutorFiltro(v === 'todos' ? '' : v)}
          >
            <SelectTrigger id="filtro-autor" className="w-64">
              <SelectValue placeholder="Todos os colunistas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os colunistas</SelectItem>
              {colunistas.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm text-slate-700">
          <Checkbox
            checked={mostrarRascunhos}
            onCheckedChange={(v) => setMostrarRascunhos(v === true)}
            aria-label="Mostrar rascunhos"
          />
          Mostrar rascunhos
        </label>
      </div>

      {/* Lista */}
      {carregando ? (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando artigos...
        </p>
      ) : erro ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>
      ) : artigos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Newspaper className="mx-auto h-8 w-8 text-slate-300" aria-hidden />
          <p className="mt-4 font-medium text-slate-700">Nenhum artigo encontrado.</p>
          <p className="mt-1 text-sm text-slate-500">
            {mostrarRascunhos
              ? 'Nenhum artigo com esses filtros.'
              : 'Rascunhos ficam ocultos — marque “Mostrar rascunhos” para vê-los.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {artigos.map((a) => (
            <li
              key={a.id}
              className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm md:flex-row md:items-center md:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">{a.title || '(sem título)'}</p>
                <p className="truncate text-sm text-slate-500">
                  {a.authorName || 'Autor removido'}
                  {a.columnName ? ` · ${a.columnName}` : ''}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {a.submitted_at ? `Enviado em ${dataCurta(a.submitted_at)}` : 'Sem data de envio'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 md:shrink-0">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClasse(a.status)}`}
                >
                  {statusLabel(a.status)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAberto(a.id)}
                  aria-label={`Abrir artigo ${a.title}`}
                  className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900"
                >
                  <Eye className="h-4 w-4" aria-hidden />
                  Abrir
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
