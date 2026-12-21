import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Loader2, Save, Send } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/hooks/use-auth'
import {
  salvarArtigo,
  enviarParaRevisao,
  getArtigo,
  getEstadoTermo,
  type ColumnArticle,
} from '@/services/colunista'
import { listarMinhasColunas, type MinhaColunaVinculo } from '@/services/colunista-colunas'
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

// ---------------------------------------------------------------------------
// /plataforma/minha-coluna/artigo/:id — Editor do artigo da coluna (passo 3),
// agora com a visão do assistente (passo 2B): com ?colunista={id} — e o id
// entre as colunas de /backend/v1/colunista/minhas-colunas — o assistente
// edita o artigo do colunista (a guarda server-side
// columnist_assistente_guard.js grava submitted_by sozinho). Sem
// ?colunista=, tudo como já era (colunista dono).
// ---------------------------------------------------------------------------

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

// Só rascunho/devolvido são editáveis (o botão Enviar só em rascunho).
function podeEditar(a: ColumnArticle): boolean {
  return a.status === 'rascunho' || a.status === 'devolvido'
}

export default function ColumnArticleEditor() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuth()
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const colunistaParam = searchParams.get('colunista') || ''

  const [artigo, setArtigo] = useState<ColumnArticle | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [titulo, setTitulo] = useState('')
  const [resumo, setResumo] = useState('')
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false)

  // Passo 2B: valida o ?colunista= contra /minhas-colunas. null = verificando.
  const [vinculos, setVinculos] = useState<MinhaColunaVinculo[] | null>(colunistaParam ? null : [])
  const vinculo = colunistaParam
    ? (vinculos || []).find((v) => v.columnist_id === colunistaParam) || null
    : null
  const modoAssistente = !!colunistaParam && !!vinculo

  useEffect(() => {
    if (!colunistaParam) return
    let vivo = true
    setVinculos(null)
    listarMinhasColunas().then((vs) => {
      if (vivo) setVinculos(vs)
    })
    return () => {
      vivo = false
    }
  }, [colunistaParam])

  const voltar = modoAssistente
    ? `/plataforma/minha-coluna?colunista=${encodeURIComponent(vinculo!.columnist_id)}`
    : '/plataforma/minha-coluna'

  const carregarArtigo = useCallback(() => {
    if (!id) return
    setCarregando(true)
    getArtigo(id)
      .then((a) => {
        setArtigo(a)
        setTitulo(a.title || '')
        setResumo(a.summary || '')
        setTexto(a.body || '')
      })
      .catch(() => {
        toast({ title: 'Erro', description: 'Artigo não encontrado.', variant: 'destructive' })
        setArtigo(null)
      })
      .finally(() => setCarregando(false))
  }, [id, toast])

  useEffect(() => {
    if (!user) return
    if (modoAssistente) {
      // Assistente: sem etapa de termo — o vínculo já autoriza.
      carregarArtigo()
      return
    }
    // Colunista dono: sem termo aceito, volta para a lista (mostra o card).
    getEstadoTermo()
      .then((t) => {
        if (t.aceito) carregarArtigo()
        else navigate('/plataforma/minha-coluna', { replace: true })
      })
      .catch(() => navigate('/plataforma/minha-coluna', { replace: true }))
  }, [user, modoAssistente, carregarArtigo, navigate])

  const salvar = async (): Promise<boolean> => {
    if (!artigo) return false
    setSalvando(true)
    try {
      const atualizado = await salvarArtigo(artigo.id, {
        title: titulo,
        summary: resumo,
        body: texto,
      })
      setArtigo(atualizado)
      toast({ title: 'Rascunho salvo' })
      return true
    } catch {
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar o artigo. Tente novamente.',
        variant: 'destructive',
      })
      return false
    } finally {
      setSalvando(false)
    }
  }

  const enviar = async () => {
    setConfirmandoEnvio(false)
    setEnviando(true)
    try {
      // Salva antes de enviar para não perder o que está no formulário.
      const atualizado = await salvarArtigo(artigo!.id, {
        title: titulo,
        summary: resumo,
        body: texto,
      })
      setArtigo(atualizado)
      await enviarParaRevisao(atualizado.id)
      toast({ title: 'Artigo enviado para a equipe editorial' })
      navigate(voltar)
    } catch {
      toast({
        title: 'Erro',
        description: 'Não foi possível enviar o artigo. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setEnviando(false)
    }
  }

  if (!user) {
    navigate('/login', { replace: true })
    return null
  }

  // Verificando o ?colunista=: tela de espera enquanto /minhas-colunas responde.
  if (colunistaParam && vinculos === null) {
    return (
      <div className="min-h-dvh bg-[#F6F3EC] px-4 py-16">
        <p className="mx-auto max-w-3xl text-sm text-[#5F5A4F]">Carregando editor...</p>
      </div>
    )
  }

  // Mesma proteção da lista (passo 3): a área do colunista exige a flag
  // columnist=true, mesmo para admin (decisão do projeto). A visão do
  // assistente (passo 2B) NÃO exige a flag — basta o vínculo válido.
  if (!modoAssistente && !user.columnist) {
    navigate('/plataforma', { replace: true })
    return null
  }

  if (carregando) {
    return (
      <div className="min-h-dvh bg-[#F6F3EC] px-4 py-16">
        <p className="mx-auto max-w-3xl text-sm text-[#5F5A4F]">Carregando artigo...</p>
      </div>
    )
  }

  if (!artigo) {
    return (
      <div className="min-h-dvh bg-[#F6F3EC] px-4 py-16">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-sm text-[#5F5A4F]">Artigo não encontrado.</p>
          <button
            type="button"
            onClick={() => navigate(voltar)}
            className="mt-4 text-sm font-medium text-[#2B2926] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D]"
          >
            ← Minha coluna
          </button>
        </div>
      </div>
    )
  }

  const nomeColunista = modoAssistente ? vinculo!.columnist_name || 'colunista' : ''
  const semTermo = modoAssistente && vinculo!.termo_aceito !== 'sim'

  return (
    <div className="min-h-dvh bg-[#F6F3EC]">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 md:px-8 md:py-12">
        {/* "← Minha coluna" — assistente volta para a coluna que assessora */}
        <button
          type="button"
          onClick={() => navigate(voltar)}
          className="mb-8 inline-flex items-center gap-1.5 rounded-full border border-[#E5DFD0] bg-white px-4 py-1.5 text-sm font-medium text-[#5F5A4F] transition-colors hover:bg-[#EFEBE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
        >
          <span aria-hidden>←</span> Minha coluna
        </button>

        <p className="text-xs font-semibold uppercase tracking-wide text-[#8A8272]">Rascunho</p>
        <h1 className="font-serif text-3xl font-bold text-[#2B2926] md:text-4xl">
          {modoAssistente ? `Artigo da coluna de ${nomeColunista}` : 'Meu artigo'}
        </h1>
        <p className="mt-2 text-sm text-[#5F5A4F]">
          {modoAssistente
            ? `Você está ajudando como assistente de ${nomeColunista}.`
            : 'Escreva o texto do seu artigo da coluna. Salve o rascunho e envie quando estiver pronto.'}
        </p>

        {semTermo ? (
          <div
            role="alert"
            className="mt-10 rounded-3xl border border-amber-200 bg-amber-50 p-6 md:p-8"
          >
            <p className="font-serif text-xl font-bold text-amber-900">
              Aguardando {nomeColunista} aceitar o termo
            </p>
            <p className="mt-2 text-sm leading-relaxed text-amber-800">
              Enquanto o termo de colaboração não for aceito pelo colunista, este artigo fica
              bloqueado para envio.
            </p>
          </div>
        ) : (
          <>
            {/* Artigo já enviado (ou além) — não edita mais */}
            {!podeEditar(artigo) ? (
              <div className="mt-10 rounded-3xl border border-[#E5DFD0] bg-white p-6 md:p-10">
                <div className="flex items-center justify-between gap-4">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      STATUS_CLASSE[artigo.status] || STATUS_CLASSE.rascunho
                    }`}
                  >
                    {STATUS_LABEL[artigo.status] || artigo.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(voltar)}
                    className="text-sm font-medium text-[#2B2926] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D]"
                  >
                    ← Minha coluna
                  </button>
                </div>
                <h2 className="mt-6 font-serif text-2xl font-bold text-[#2B2926]">
                  {artigo.title || 'Sem título'}
                </h2>
                {artigo.summary && (
                  <p className="mt-2 text-sm leading-relaxed text-[#5F5A4F]">{artigo.summary}</p>
                )}
                <div className="prose prose-sm mt-6 max-w-none whitespace-pre-wrap text-[#2B2926]">
                  {artigo.body || 'Sem conteúdo.'}
                </div>
              </div>
            ) : (
              <>
                <div className="mt-10 rounded-3xl border border-[#E5DFD0] bg-white p-6 md:p-10">
                  <div className="grid gap-5">
                    <div>
                      <label htmlFor="titulo" className="text-sm font-medium text-[#2B2926]">
                        Título
                      </label>
                      <input
                        id="titulo"
                        type="text"
                        value={titulo}
                        onChange={(e) => setTitulo(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-[#D9D2C0] bg-white px-4 py-2.5 text-sm text-[#2B2926] focus:border-[#FBBF2D] focus:outline-none focus:ring-2 focus:ring-[#FBBF2D]/40"
                      />
                    </div>
                    <div>
                      <label htmlFor="resumo" className="text-sm font-medium text-[#2B2926]">
                        Resumo
                      </label>
                      <textarea
                        id="resumo"
                        value={resumo}
                        onChange={(e) => setResumo(e.target.value)}
                        rows={3}
                        className="mt-1.5 w-full rounded-xl border border-[#D9D2C0] bg-white px-4 py-2.5 text-sm text-[#2B2926] focus:border-[#FBBF2D] focus:outline-none focus:ring-2 focus:ring-[#FBBF2D]/40"
                      />
                    </div>
                    <div>
                      <label htmlFor="conteudo" className="text-sm font-medium text-[#2B2926]">
                        Conteúdo
                      </label>
                      <textarea
                        id="conteudo"
                        value={texto}
                        onChange={(e) => setTexto(e.target.value)}
                        rows={12}
                        className="mt-1.5 w-full rounded-xl border border-[#D9D2C0] bg-white px-4 py-2.5 text-sm text-[#2B2926] focus:border-[#FBBF2D] focus:outline-none focus:ring-2 focus:ring-[#FBBF2D]/40"
                      />
                    </div>
                  </div>

                  <div className="mt-8 flex flex-col gap-3 border-t border-[#EFEAE0] pt-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2 text-xs text-[#8A8272]">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          STATUS_CLASSE[artigo.status] || STATUS_CLASSE.rascunho
                        }`}
                      >
                        {STATUS_LABEL[artigo.status] || artigo.status}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={salvar}
                        disabled={salvando || enviando}
                        className="inline-flex items-center justify-center gap-2 rounded-full border border-[#D9D2C0] bg-white px-5 py-2.5 text-sm font-semibold text-[#2B2926] transition-colors hover:bg-[#EFEBE0] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
                      >
                        {salvando ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        ) : (
                          <Save className="h-4 w-4" aria-hidden />
                        )}
                        Salvar rascunho
                      </button>
                      {artigo.status === 'rascunho' && (
                        <button
                          type="button"
                          onClick={() => setConfirmandoEnvio(true)}
                          disabled={salvando || enviando}
                          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#FBBF2D] px-5 py-2.5 text-sm font-semibold text-[#2B2926] transition-colors hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
                        >
                          {enviando ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                          ) : (
                            <Send className="h-4 w-4" aria-hidden />
                          )}
                          Enviar para revisão
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Confirmação de envio */}
      <AlertDialog
        open={confirmandoEnvio}
        onOpenChange={(aberto) => !aberto && setConfirmandoEnvio(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enviar para revisão?</AlertDialogTitle>
            <AlertDialogDescription>
              O artigo vai para a equipe editorial e não pode mais ser editado por você.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                enviar()
              }}
            >
              Enviar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
