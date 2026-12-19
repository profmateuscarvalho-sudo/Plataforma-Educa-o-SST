import { useEffect, useState } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { statusClasse, statusLabel, dataCurta } from '@/components/admin/colunista-status'
import { errMessage } from '@/services/admin-colunistas'
import {
  getArtigoAdmin,
  mudarStatus,
  salvarEdicao,
  salvarNotas,
  type ArtigoAdmin,
} from '@/services/admin-artigos'

// ---------------------------------------------------------------------------
// Tela de leitura + painel editorial de UM artigo do colunista (passo 4B).
// O corpo é HTML rico gravado pelo RichTextEditor, que não exporta renderer —
// por isso dangerouslySetInnerHTML (conteúdo que o PRÓPRIO autor escreveu).
// Ações: Em revisão, Devolver (exige observação), Aprovar, Publicar (exige
// edição). Observações e edição salvam também de forma independente.
// ---------------------------------------------------------------------------

type Props = {
  artigoId: string
  onVoltar: () => void
  onAtualizado: () => void
}

export default function ArtigoAdminDetalhe({ artigoId, onVoltar, onAtualizado }: Props) {
  const { toast } = useToast()
  const [artigo, setArtigo] = useState<ArtigoAdmin | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  // Painel lateral — estados locais sincronizados com o artigo carregado
  const [notas, setNotas] = useState('')
  const [edicao, setEdicao] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let vivo = true
    setCarregando(true)
    setErro(null)
    getArtigoAdmin(artigoId)
      .then((a) => {
        if (!vivo) return
        setArtigo(a)
        setNotas(a.editor_notes)
        setEdicao(a.edition)
      })
      .catch((e) => vivo && setErro(errMessage(e)))
      .finally(() => vivo && setCarregando(false))
    return () => {
      vivo = false
    }
  }, [artigoId])

  const aplicar = async (acao: string, fn: () => Promise<ArtigoAdmin | void>, sucesso: string) => {
    if (!artigo || salvando) return
    setSalvando(true)
    try {
      const novo = await fn()
      if (novo) setArtigo(novo)
      toast({ title: sucesso })
      onAtualizado()
    } catch (err) {
      toast({
        title: 'Erro',
        description: errMessage(err) || `Não foi possível ${acao}.`,
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const mudarPara = (novoStatus: string, extras: Record<string, unknown> = {}) =>
    aplicar(
      novoStatus === 'publicado' ? 'marcar como publicado' : 'salvar o status',
      () => mudarStatus(artigo!.id, novoStatus, extras),
      `Status alterado para "${statusLabel(novoStatus)}"`,
    )

  const publicar = () => {
    if (!edicao.trim()) {
      toast({
        title: 'Edição obrigatória',
        description: 'Preencha o campo Edição (ex.: Nº 37) antes de publicar.',
        variant: 'destructive',
      })
      return
    }
    mudarPara('publicado', { published_at: new Date().toISOString(), edition: edicao.trim() })
  }

  const devolver = () => {
    if (!notas.trim()) {
      toast({
        title: 'Observação obrigatória',
        description: 'Escreva as observações para o autor antes de devolver.',
        variant: 'destructive',
      })
      return
    }
    mudarPara('devolvido', { editor_notes: notas })
  }

  if (carregando) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando artigo...
      </p>
    )
  }

  if (erro || !artigo) {
    return (
      <div className="rounded-2xl bg-red-50 p-6 text-sm text-red-700">
        {erro || 'Artigo não encontrado.'}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Button
        type="button"
        variant="ghost"
        onClick={onVoltar}
        className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Voltar para a lista
      </Button>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Leitura */}
        <article className="space-y-5 lg:col-span-2">
          <span
            className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${statusClasse(artigo.status)}`}
          >
            {statusLabel(artigo.status)}
          </span>

          {artigo.cover_url && (
            <img
              src={artigo.cover_url}
              alt={`Capa do artigo ${artigo.title}`}
              width={800}
              height={450}
              className="aspect-video w-full rounded-2xl object-cover"
            />
          )}

          <h3 className="font-serif text-2xl font-bold text-slate-900 md:text-3xl">
            {artigo.title}
          </h3>
          <p className="text-sm text-slate-500">
            {artigo.authorName || 'Autor removido'}
            {artigo.columnName ? ` · ${artigo.columnName}` : ''}
            {artigo.submitted_at ? ` · Enviado em ${dataCurta(artigo.submitted_at)}` : ''}
            {artigo.published_at ? ` · Publicado em ${dataCurta(artigo.published_at)}` : ''}
          </p>

          {artigo.summary && (
            <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
              {artigo.summary}
            </p>
          )}

          {/* Corpo rico (editor gravou HTML). Fonte: o próprio autor/admin. */}
          <div
            className="prose prose-slate max-w-none"
            dangerouslySetInnerHTML={{ __html: artigo.body }}
          />
        </article>

        {/* Painel editorial */}
        <aside className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="space-y-2">
            <Label htmlFor="notas-autor">Observações para o autor</Label>
            <Textarea
              id="notas-autor"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              rows={5}
              placeholder="Ex.: revise o 2º parágrafo e cite as fontes"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={salvando}
              onClick={() =>
                aplicar(
                  'salvar as observações',
                  () => salvarNotas(artigo.id, notas),
                  'Observações salvas',
                )
              }
            >
              {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Salvar observações
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="edicao">Edição</Label>
            <Input
              id="edicao"
              value={edicao}
              onChange={(e) => setEdicao(e.target.value)}
              maxLength={300}
              placeholder="Ex.: Nº 37"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={salvando}
              onClick={() =>
                aplicar('salvar a edição', () => salvarEdicao(artigo.id, edicao), 'Edição salva')
              }
            >
              {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Salvar edição
            </Button>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-5">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={salvando || artigo.status === 'em_revisao'}
              onClick={() => mudarPara('em_revisao')}
            >
              Em revisão
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
              disabled={salvando || artigo.status === 'devolvido'}
              onClick={devolver}
            >
              Devolver ao autor
            </Button>
            <Button
              type="button"
              className="w-full bg-green-600 text-white hover:bg-green-700"
              disabled={salvando || artigo.status === 'aprovado'}
              onClick={() => mudarPara('aprovado')}
            >
              Aprovar
            </Button>
            <Button
              type="button"
              className="w-full bg-slate-900 text-white hover:bg-slate-800"
              disabled={salvando || artigo.status === 'publicado'}
              onClick={publicar}
            >
              Marcar como publicado
            </Button>
          </div>
        </aside>
      </div>
    </div>
  )
}
