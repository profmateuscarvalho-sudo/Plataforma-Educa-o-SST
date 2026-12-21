import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ExternalLink, FileText, Loader2, PenLine, Plus, Trash2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/hooks/use-auth'
import {
  aceitarTermo,
  criarRascunho,
  excluirArtigo,
  getEstadoTermo,
  listarMeusArtigos,
  type ColumnArticle,
  type EstadoTermo,
} from '@/services/colunista'
import { MeusAssistentesSection } from '@/components/colunista/MeusAssistentesSection'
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
// /plataforma/minha-coluna — Colunista, passos 2 e 3.
// Visual do Hub/Caderno: fundo #F6F3EC, Playfair Display nos títulos, Inter
// no texto, pílula "← Hub" que volta ao Hub. Sem o termo aceito, a página
// mostra apenas o card do termo; depois do aceite, mostra o nome da coluna,
// o botão "+ Novo artigo" e a lista de artigos com selo colorido de status.
// Passo 3: cada artigo abre o editor em /plataforma/minha-coluna/artigo/:id
// e rascunhos ganham botão "Excluir" com confirmação.
// Passo 2A: seção "Meus assistentes" no fim da página (após o aceite).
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

function dataCurta(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return ''
  }
}

export default function MinhaColuna() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuth()
  const [termo, setTermo] = useState<EstadoTermo | null>(null)
  const [liOTexto, setLiOTexto] = useState(false)
  const [aceitando, setAceitando] = useState(false)
  const [artigos, setArtigos] = useState<ColumnArticle[]>([])
  const [carregandoArtigos, setCarregandoArtigos] = useState(true)
  const [criando, setCriando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [confirmarExclusao, setConfirmarExclusao] = useState<ColumnArticle | null>(null)
  const recarregarRef = useRef<() => void>(() => {})

  const recarregar = useCallback(() => {
    setCarregandoArtigos(true)
    listarMeusArtigos()
      .then(setArtigos)
      .catch(() => setArtigos([]))
      .finally(() => setCarregandoArtigos(false))
  }, [])
  recarregarRef.current = recarregar

  useEffect(() => {
    getEstadoTermo()
      .then(setTermo)
      .catch(() => setTermo({ aceito: false, pdfUrl: null }))
  }, [])

  useEffect(() => {
    if (termo?.aceito) recarregar()
  }, [termo?.aceito, recarregar])

  const aceitar = async () => {
    setAceitando(true)
    try {
      await aceitarTermo()
      setTermo({ aceito: true, pdfUrl: termo?.pdfUrl ?? null })
      toast({ title: 'Termo aceito com sucesso' })
    } catch {
      toast({
        title: 'Erro',
        description: 'Não foi possível gravar o aceite. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setAceitando(false)
    }
  }

  const novoArtigo = async () => {
    setCriando(true)
    try {
      const artigo = await criarRascunho()
      navigate(`/plataforma/minha-coluna/artigo/${artigo.id}`)
    } catch {
      toast({
        title: 'Erro',
        description: 'Não foi possível criar o rascunho.',
        variant: 'destructive',
      })
    } finally {
      setCriando(false)
    }
  }

  const excluir = async () => {
    if (!confirmarExclusao) return
    setExcluindo(true)
    try {
      await excluirArtigo(confirmarExclusao.id)
      setConfirmarExclusao(null)
      toast({ title: 'Artigo excluído' })
      recarregarRef.current()
    } catch {
      toast({
        title: 'Erro',
        description: 'Não foi possível excluir o artigo. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  if (!user) {
    navigate('/login', { replace: true })
    return null
  }
  // Mesma proteção do editor (passo 3): a área do colunista exige a flag
  // columnist=true, mesmo para admin (decisão do projeto).
  if (!user.columnist) {
    navigate('/plataforma', { replace: true })
    return null
  }

  const nomeColuna = user.column_name || 'Minha coluna'
  const aceito = !!termo?.aceito

  return (
    <div className="min-h-dvh bg-[#F6F3EC]">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-8 md:py-12">
        {/* Pílula "← Hub" */}
        <button
          type="button"
          onClick={() => navigate('/plataforma')}
          className="mb-8 inline-flex items-center gap-1.5 rounded-full border border-[#E5DFD0] bg-white px-4 py-1.5 text-sm font-medium text-[#5F5A4F] transition-colors hover:bg-[#EFEBE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
        >
          <span aria-hidden>←</span> Hub
        </button>

        {/* Título da página */}
        <h1 className="font-serif text-3xl font-bold text-[#2B2926] md:text-4xl">{nomeColuna}</h1>
        <p className="mt-2 text-sm text-[#5F5A4F]">
          Escreva, acompanhe o status e publique seus artigos na Revista Educação SST.
        </p>

        {/* Card do termo — antes do aceite, NADA mais aparece */}
        {!aceito && (
          <section
            aria-label="Termo de Colaboração do Colunista"
            className="mt-10 rounded-3xl border border-[#E5DFD0] bg-white p-6 shadow-sm md:p-10"
          >
            <h2 className="font-serif text-2xl font-bold text-[#2B2926]">
              Termo de Colaboração do Colunista
            </h2>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#5F5A4F]">
              Antes de escrever sua primeira coluna, precisamos que você leia e concorde com o termo
              de colaboração. Ele define como seus textos serão publicados na Revista Educação SST.
            </p>

            {termo?.pdfUrl ? (
              <a
                href={termo.pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#2B2926] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#3D3A34] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
              >
                <FileText className="h-4 w-4" aria-hidden /> Abrir o termo (PDF)
                <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden />
              </a>
            ) : (
              <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                O PDF do termo ainda não foi configurado pela equipe. Avisaremos quando estiver
                disponível.
              </p>
            )}

            <div className="mt-8 flex flex-col gap-4 border-t border-[#EFEAE0] pt-6">
              <label className="flex items-start gap-3 text-sm text-[#2B2926]">
                <input
                  type="checkbox"
                  checked={liOTexto}
                  onChange={(e) => setLiOTexto(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#FBBF2D]"
                />
                <span>Li e aceito o termo</span>
              </label>
              <button
                type="button"
                onClick={aceitar}
                disabled={!liOTexto || aceitando}
                className="inline-flex w-fit items-center gap-2 rounded-full bg-[#FBBF2D] px-6 py-3 text-sm font-semibold text-[#2B2926] transition-colors hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
              >
                {aceitando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Aceitar e continuar
              </button>
            </div>
          </section>
        )}

        {/* Depois do aceite: artigos */}
        {aceito && (
          <section aria-label="Meus artigos" className="mt-10">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-serif text-xl font-bold text-[#2B2926] md:text-2xl">
                Meus artigos
              </h2>
              <button
                type="button"
                onClick={novoArtigo}
                disabled={criando}
                className="inline-flex items-center gap-2 rounded-full bg-[#FBBF2D] px-5 py-2.5 text-sm font-semibold text-[#2B2926] transition-colors hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D] focus-visible:ring-offset-2"
              >
                {criando ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden />
                )}
                Novo artigo
              </button>
            </div>

            {carregandoArtigos ? (
              <p className="mt-6 text-sm text-[#5F5A4F]">Carregando artigos...</p>
            ) : artigos.length === 0 ? (
              <div className="mt-6 rounded-3xl border border-dashed border-[#D9D2C0] bg-white/60 p-10 text-center">
                <PenLine className="mx-auto h-8 w-8 text-[#B9B09A]" aria-hidden />
                <p className="mt-4 text-sm text-[#5F5A4F]">
                  Você ainda não tem artigos. Clique em <strong>Novo artigo</strong> para começar.
                </p>
              </div>
            ) : (
              <ul className="mt-6 space-y-3">
                {artigos.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-[#E5DFD0] bg-white px-5 py-4 shadow-sm"
                  >
                    <Link
                      to={`/plataforma/minha-coluna/artigo/${a.id}`}
                      className="min-w-0 flex-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D]"
                    >
                      <p className="truncate font-medium text-[#2B2926] hover:underline">
                        {a.title || 'Sem título'}
                      </p>
                      <p className="mt-0.5 text-xs text-[#8A8272]">{dataCurta(a.created)}</p>
                    </Link>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          STATUS_CLASSE[a.status] || STATUS_CLASSE.rascunho
                        }`}
                      >
                        {STATUS_LABEL[a.status] || a.status}
                      </span>
                      {a.status === 'rascunho' && (
                        <button
                          type="button"
                          onClick={() => setConfirmarExclusao(a)}
                          aria-label={`Excluir artigo ${a.title || 'Sem título'}`}
                          title="Excluir rascunho"
                          className="rounded-full p-2 text-[#8A8272] transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF2D]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Meus assistentes — pessoas que escrevem/enviam no nome do colunista */}
        {aceito && (
          <section
            aria-label="Meus assistentes"
            className="mt-10 rounded-3xl border border-[#E5DFD0] bg-white p-6 shadow-sm md:p-8"
          >
            <h2 className="font-serif text-xl font-bold text-[#2B2926] md:text-2xl">
              Meus assistentes
            </h2>
            <p className="mt-1 text-sm text-[#5F5A4F]">
              Pessoas que podem escrever e enviar artigos em seu nome.
            </p>
            <div className="mt-5">
              <MeusAssistentesSection variante="colunista" />
            </div>
          </section>
        )}
      </div>

      {/* Confirmação de exclusão — só rascunhos têm o botão Excluir */}
      <AlertDialog
        open={!!confirmarExclusao}
        onOpenChange={(aberto) => !aberto && setConfirmarExclusao(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir rascunho?</AlertDialogTitle>
            <AlertDialogDescription>
              O artigo "{confirmarExclusao?.title || 'Sem título'}" será excluído definitivamente.
              Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter artigo</AlertDialogCancel>
            <AlertDialogAction
              onClick={excluir}
              disabled={excluindo}
              className="bg-red-600 font-semibold text-white hover:bg-red-700"
            >
              {excluindo && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
