import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ImagePlus, Loader2, X } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/hooks/use-auth'
import { RichTextEditor } from '@/components/RichTextEditor'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  coverUrl,
  enviarParaRevisao,
  getArtigo,
  salvarArtigo,
  type ColumnArticle,
} from '@/services/colunista'

// ---------------------------------------------------------------------------
// /plataforma/minha-coluna/artigo/:id — Colunista, passo 3: editor do artigo.
// Visual do Caderno: fundo #F6F3EC, folha branca central, título em Playfair
// 38px, resumo com contador (300), capa opcional e o MESMO RichTextEditor do
// Caderno. Salvamento automático 2s após parar de digitar ("Salvo às HH:MM").
// Em rascunho/devolvido: "Salvar rascunho" + "Enviar para revisão" (amarelo
// #FBBF2D, com confirmação). Nos demais status: somente leitura com selo.
// ---------------------------------------------------------------------------

const RESUMO_MAX = 300
const AUTO_SAVE_MS = 2000

const STATUS_LABEL: Record<string, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  em_revisao: 'Em revisão',
  aprovado: 'Aprovado',
  publicado: 'Publicado',
  devolvido: 'Devolvido',
}

const STATUS_CLASSE: Record<string, string> = {
  rascunho: 'bg-slate-200 text-slate-700',
  enviado: 'bg-blue-100 text-blue-700',
  em_revisao: 'bg-amber-100 text-amber-700',
  aprovado: 'bg-green-100 text-green-700',
  publicado: 'bg-green-800 text-white',
  devolvido: 'bg-red-100 text-red-700',
}

/** Só rascunho e devolvido são editáveis; todo o resto é somente leitura. */
const editavel = (status: string) => status === 'rascunho' || status === 'devolvido'

type EstadoAutoSave = 'idle' | 'dirty' | 'saving' | 'saved'

export default function ColumnArticleEditor() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { toast } = useToast()
  const { user } = useAuth()

  const [artigo, setArtigo] = useState<ColumnArticle | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [body, setBody] = useState('')
  const [coverPreview, setCoverPreview] = useState('')
  const coverFileRef = useRef<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [confirmaEnvio, setConfirmaEnvio] = useState(false)
  const [salvandoManual, setSalvandoManual] = useState(false)

  const [autoSave, setAutoSave] = useState<EstadoAutoSave>('idle')
  const [salvoAs, setSalvoAs] = useState('')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Proteção: mesma da Minha coluna — só entra quem é colunista (a flag vale
  // mesmo para admin; ver decisão do projeto sobre /plataforma/minha-coluna).
  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true })
      return
    }
    if (!user.columnist) navigate('/plataforma/minha-coluna', { replace: true })
  }, [user, navigate])

  // Carrega o artigo do autor (a regra da 0193 já nega artigo alheio → 404).
  useEffect(() => {
    if (!id || !user?.columnist) return
    let vivo = true
    setCarregando(true)
    getArtigo(id)
      .then((a) => {
        if (!vivo) return
        setArtigo(a)
        setTitle(a.title === 'Sem título' ? '' : a.title)
        setSummary(a.summary)
        setBody(a.body)
        setCoverPreview(coverUrl(a))
      })
      .catch(() => {
        if (!vivo) return
        toast({
          title: 'Artigo não encontrado',
          description: 'Ele pode ter sido excluído ou não é seu.',
          variant: 'destructive',
        })
        navigate('/plataforma/minha-coluna', { replace: true })
      })
      .finally(() => vivo && setCarregando(false))
    return () => {
      vivo = false
    }
  }, [id, user?.columnist, navigate, toast])

  const podeEditar = !!artigo && editavel(artigo.status)

  const cancelarAutoSave = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => cancelarAutoSave, [cancelarAutoSave])

  // Persiste título/resumo/corpo/capa (autosave e "Salvar rascunho").
  const persistir = useCallback(async () => {
    if (!id || !podeEditar) return
    const salvo = await salvarArtigo(id, {
      title: title.trim() || 'Sem título',
      summary: summary,
      body: body,
      coverFile: coverFileRef.current,
    })
    coverFileRef.current = null
    setArtigo(salvo)
    setAutoSave('saved')
    setSalvoAs(
      new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    )
  }, [id, podeEditar, title, summary, body])

  // Autosave: 2s após parar de digitar (padrão do Caderno).
  const notificarMudanca = useCallback(() => {
    if (!podeEditar) return
    setAutoSave('dirty')
    cancelarAutoSave()
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      setAutoSave('saving')
      persistir().catch(() => setAutoSave('dirty'))
    }, AUTO_SAVE_MS)
  }, [podeEditar, cancelarAutoSave, persistir])

  // Enviar para revisão: salva o que houver pendente e grava status=enviado.
  const enviar = async () => {
    if (!id || !artigo) return
    setEnviando(true)
    try {
      cancelarAutoSave()
      await persistir()
      const atualizado = await enviarParaRevisao(id)
      setArtigo(atualizado)
      toast({ title: 'Artigo enviado para revisão' })
    } catch {
      toast({
        title: 'Erro',
        description: 'Não foi possível enviar o artigo para revisão. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setEnviando(false)
      setConfirmaEnvio(false)
    }
  }

  // Capa: guarda o arquivo e mostra pré-visualização imediata (o upload vai
  // junto no próximo autosave / Salvar rascunho / Enviar para revisão).
  const escolherCapa = (file: File | null) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast({ title: 'A capa precisa ser uma imagem', variant: 'destructive' })
      return
    }
    coverFileRef.current = file
    setCoverPreview(URL.createObjectURL(file))
    notificarMudanca()
  }

  const removerCapa = () => {
    coverFileRef.current = null
    setCoverPreview('')
    notificarMudanca()
  }

  const indicador = useMemo(() => {
    if (autoSave === 'saving') return 'Salvando…'
    if (autoSave === 'saved' && salvoAs) return `Salvo às ${salvoAs}`
    return ''
  }, [autoSave, salvoAs])

  const seloStatus = useMemo(() => {
    if (!artigo) return null
    if (artigo.status === 'publicado') {
      return artigo.edition
        ? `Publicado na edição ${artigo.edition}`
        : 'Publicado na Revista Educação SST'
    }
    if (artigo.status !== 'rascunho' && artigo.status !== 'devolvido') {
      return 'Em análise pela equipe da Revista'
    }
    return null
  }, [artigo])

  // ------------------------------------------------------------------ render
  if (carregando || !user || !user.columnist) {
    return (
      <div className="min-h-dvh bg-[#F6F3EC] px-4 py-16">
        <p className="mx-auto max-w-3xl text-sm text-[#5F5A4F]">Carregando artigo...</p>
      </div>
    )
  }

  const editorial = artigo?.status === 'devolvido' && artigo.editor_notes

  return (
    <div className="min-h-dvh bg-[#F6F3EC]">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-8 md:py-12">
        {/* Pílula "← Minha coluna" */}
        <button
          type="button"
          onClick={() => {
            cancelarAutoSave()
            navigate('/plataforma/minha-coluna')
          }}
          className="mb-8 inline-flex items-center gap-1.5 rounded-full border border-[#E5DFD0] bg-white px-4 py-1.5 text-sm font-medium text-[#5F5A4F] transition-colors hover:bg-[#EFEBE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
        >
          <span aria-hidden>←</span> Minha coluna
        </button>

        {/* Selo de status + (devolvido) observações da equipe */}
        {artigo && (
          <>
            <div className="mb-6 flex flex-wrap items-center gap-3">
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  STATUS_CLASSE[artigo.status] || STATUS_CLASSE.rascunho
                }`}
              >
                {STATUS_LABEL[artigo.status] || artigo.status}
              </span>
              {seloStatus && <p className="text-sm text-[#5F5A4F]">{seloStatus}</p>}
            </div>

            {editorial && (
              <div
                role="alert"
                className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-4"
              >
                <p className="text-sm font-semibold text-red-800">Observações da equipe</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-red-700">
                  {artigo.editor_notes}
                </p>
              </div>
            )}
          </>
        )}

        {/* Folha branca central */}
        <div className="rounded-3xl border border-[#E5DFD0] bg-white p-6 shadow-sm md:p-10">
          {podeEditar ? (
            <>
              {/* Título — Playfair 38px */}
              <label htmlFor="artigo-titulo" className="sr-only">
                Título do artigo
              </label>
              <input
                id="artigo-titulo"
                type="text"
                value={title}
                maxLength={300}
                onChange={(e) => {
                  setTitle(e.target.value)
                  notificarMudanca()
                }}
                placeholder="Título do artigo"
                autoComplete="off"
                className="w-full border-0 border-b border-transparent bg-transparent font-serif text-[38px] font-bold leading-[1.15] text-[#2B2926] placeholder:text-[#C9C1AC] focus:border-[#E5DFD0] focus:outline-none focus:ring-0"
              />

              {/* Resumo — até 300 caracteres, com contador */}
              <div className="mt-6">
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor="artigo-resumo" className="text-sm font-semibold text-[#2B2926]">
                    Resumo
                  </label>
                  <span
                    className={`text-xs ${summary.length >= RESUMO_MAX ? 'text-red-600' : 'text-[#8A8272]'}`}
                    aria-live="polite"
                  >
                    {summary.length}/{RESUMO_MAX}
                  </span>
                </div>
                <textarea
                  id="artigo-resumo"
                  value={summary}
                  maxLength={RESUMO_MAX}
                  rows={3}
                  onChange={(e) => {
                    setSummary(e.target.value)
                    notificarMudanca()
                  }}
                  placeholder="Uma breve descrição do que o leitor vai encontrar no artigo."
                  autoComplete="off"
                  className="mt-2 w-full resize-none rounded-xl border border-[#E5DFD0] bg-[#FBF9F4] px-4 py-3 text-sm leading-relaxed text-[#2B2926] placeholder:text-[#C9C1AC] focus:border-[#FBBF2D] focus:outline-none focus:ring-2 focus:ring-[#FBBF2D]/40"
                />
              </div>

              {/* Capa opcional */}
              <div className="mt-6">
                <span className="text-sm font-semibold text-[#2B2926]">Capa (opcional)</span>
                {coverPreview ? (
                  <div className="mt-2 flex items-start gap-4">
                    <img
                      src={coverPreview}
                      alt="Capa do artigo"
                      width={160}
                      height={100}
                      className="h-24 w-40 rounded-xl border border-[#E5DFD0] object-cover"
                    />
                    <div className="flex flex-col gap-2">
                      <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-full border border-[#E5DFD0] px-4 py-2 text-xs font-medium text-[#2B2926] transition-colors hover:bg-[#EFEBE0] focus-within:outline-none focus-within:ring-2 focus-within:ring-[#FBBF2D]">
                        <ImagePlus className="h-4 w-4" aria-hidden /> Trocar imagem
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => escolherCapa(e.target.files?.[0] ?? null)}
                        />
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={removerCapa}
                        className="w-fit gap-1.5 text-red-600 hover:bg-red-50 hover:text-red-700"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden /> Remover capa
                      </Button>
                    </div>
                  </div>
                ) : (
                  <label className="mt-2 flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#D9D2C0] bg-[#FBF9F4] px-4 py-8 text-sm text-[#8A8272] transition-colors hover:bg-[#F3EFE5] focus-within:outline-none focus-within:ring-2 focus-within:ring-[#FBBF2D]">
                    <ImagePlus className="h-6 w-6" aria-hidden />
                    <span>Clique para escolher uma imagem de capa</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => escolherCapa(e.target.files?.[0] ?? null)}
                    />
                  </label>
                )}
              </div>

              {/* Corpo — o mesmo editor de texto rico do Caderno */}
              <div className="mt-8">
                <span className="text-sm font-semibold text-[#2B2926]">Conteúdo</span>
                <div className="mt-2">
                  <RichTextEditor
                    value={body}
                    onChange={(html) => {
                      setBody(html)
                      notificarMudanca()
                    }}
                  />
                </div>
              </div>

              {/* Ações: autosave + Salvar rascunho + Enviar para revisão */}
              <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-[#EFEAE0] pt-6">
                {indicador && (
                  <p aria-live="polite" className="text-sm text-[#8A8272]">
                    {indicador}
                  </p>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={salvandoManual || autoSave === 'saving'}
                    onClick={async () => {
                      setSalvandoManual(true)
                      try {
                        cancelarAutoSave()
                        await persistir()
                        toast({ title: 'Rascunho salvo' })
                      } catch {
                        toast({
                          title: 'Erro',
                          description: 'Não foi possível salvar o rascunho. Tente novamente.',
                          variant: 'destructive',
                        })
                      } finally {
                        setSalvandoManual(false)
                      }
                    }}
                    className="rounded-full border-[#E5DFD0] bg-white text-[#2B2926] hover:bg-[#EFEBE0]"
                  >
                    {salvandoManual && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    Salvar rascunho
                  </Button>
                  <Button
                    type="button"
                    disabled={enviando}
                    onClick={() => setConfirmaEnvio(true)}
                    className="rounded-full bg-[#FBBF2D] font-semibold text-[#2B2926] hover:brightness-95"
                  >
                    {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    Enviar para revisão
                  </Button>
                </div>
              </div>
            </>
          ) : (
            /* Somente leitura — enviado / em_revisao / aprovado / publicado */
            artigo && (
              <article>
                {coverPreview && (
                  <img
                    src={coverPreview}
                    alt="Capa do artigo"
                    width={640}
                    height={360}
                    className="mb-6 aspect-video w-full rounded-2xl border border-[#E5DFD0] object-cover"
                  />
                )}
                <h1 className="font-serif text-[38px] font-bold leading-[1.15] text-[#2B2926]">
                  {artigo.title === 'Sem título' ? 'Sem título' : artigo.title}
                </h1>
                {artigo.summary && (
                  <p className="mt-4 border-l-4 border-[#FBBF2D] pl-4 text-base leading-relaxed text-[#5F5A4F]">
                    {artigo.summary}
                  </p>
                )}
                <div
                  className="prose prose-sm sm:prose-base mt-8 max-w-none text-[16px] leading-[1.7] text-[#2B2926]"
                  // RichTextEditor não exporta renderer — padrão do projeto
                  // (mesmo caminho do Caderno): o HTML é o próprio corpo do artigo.
                  dangerouslySetInnerHTML={{ __html: artigo.body }}
                />
              </article>
            )
          )}
        </div>
      </div>

      {/* Confirmação do envio para revisão */}
      <AlertDialog open={confirmaEnvio} onOpenChange={setConfirmaEnvio}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar para revisão?</AlertDialogTitle>
            <AlertDialogDescription>
              Depois de enviado, o artigo fica em análise pela equipe da Revista e não pode mais ser
              editado até que você receba um retorno.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar para a edição</AlertDialogCancel>
            <AlertDialogAction
              onClick={enviar}
              className="bg-[#FBBF2D] font-semibold text-[#2B2926] hover:brightness-95"
            >
              {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Enviar agora
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
