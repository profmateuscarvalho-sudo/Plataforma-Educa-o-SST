// Seção "Meus assistentes" — usada em /plataforma/minha-coluna (colunista,
// sem columnist_id) e no painel lateral de /admin/colunistas (admin, com
// columnist_id). Lista os vínculos, adiciona por e-mail e remove com
// confirmação. Erros do backend chegam em português e são exibidos inline.
import { useCallback, useEffect, useState } from 'react'
import { Loader2, Plus, Trash2, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  adicionarAssistente,
  listarAssistentes,
  removerAssistente,
  type AssistenteVinculo,
} from '@/services/colunista-assistentes'

interface MeusAssistentesProps {
  /** Admin envia o id do colunista da linha; colunista logado omita. */
  columnistId?: string
  /** Paleta: "colunista" (tons quentes de Minha coluna) ou "admin" (slate). */
  variante?: 'colunista' | 'admin'
}

const CORES = {
  colunista: {
    texto: 'text-[#5F5A4F]',
    card: 'border-[#E5DFD0] bg-white shadow-sm',
    vazio: 'border-[#D9D2C0] bg-white/60 text-[#5F5A4F]',
    avatar: 'bg-[#EFEBE0] text-[#5F5A4F]',
    secundario: 'text-[#8A8272]',
  },
  admin: {
    texto: 'text-slate-500',
    card: 'border-slate-200 bg-white shadow-sm',
    vazio: 'border-dashed border-slate-300 bg-slate-50 text-slate-500',
    avatar: 'bg-slate-100 text-slate-600',
    secundario: 'text-slate-500',
  },
} as const

/** "2024-03-05 10:00:00.000Z" → "05/03/2024". */
function dataBr(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function MeusAssistentesSection({
  columnistId,
  variante = 'colunista',
}: MeusAssistentesProps) {
  const c = CORES[variante]
  const [lista, setLista] = useState<AssistenteVinculo[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [adicionando, setAdicionando] = useState(false)
  const [erroForm, setErroForm] = useState<string | null>(null)
  const [paraRemover, setParaRemover] = useState<AssistenteVinculo | null>(null)
  const [removendo, setRemovendo] = useState(false)

  const recarregar = useCallback(() => {
    setCarregando(true)
    setErro(null)
    listarAssistentes(columnistId)
      .then((items) => setLista(items.filter((v) => v.active !== false)))
      .catch((err: unknown) => {
        setErro(
          (err as { message?: string })?.message ||
            'Não foi possível carregar os assistentes. Tente novamente.',
        )
        setLista([])
      })
      .finally(() => setCarregando(false))
  }, [columnistId])

  useEffect(() => {
    recarregar()
  }, [recarregar])

  const adicionar = async (e: React.FormEvent) => {
    e.preventDefault()
    const valor = email.trim()
    if (!valor || !valor.includes('@')) {
      setErroForm('Informe um e-mail válido.')
      return
    }
    setAdicionando(true)
    setErroForm(null)
    try {
      await adicionarAssistente(valor, columnistId)
      setEmail('')
      recarregar()
    } catch (err) {
      setErroForm((err as Error)?.message || 'Não foi possível adicionar o assistente.')
    } finally {
      setAdicionando(false)
    }
  }

  const remover = async () => {
    if (!paraRemover) return
    setRemovendo(true)
    try {
      await removerAssistente(paraRemover.id)
      setParaRemover(null)
      recarregar()
    } catch (err) {
      setErroForm((err as Error)?.message || 'Não foi possível remover o assistente.')
      setParaRemover(null)
    } finally {
      setRemovendo(false)
    }
  }

  const idCampo = `assistente-email-${columnistId || 'eu'}`

  return (
    <div>
      <form onSubmit={adicionar} className="flex flex-col gap-2 sm:flex-row">
        <div className="flex-1">
          <label htmlFor={idCampo} className="sr-only">
            E-mail do assistente
          </label>
          <Input
            id={idCampo}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (erroForm) setErroForm(null)
            }}
            placeholder="E-mail da pessoa (precisa ter conta na plataforma)"
            disabled={adicionando}
          />
        </div>
        <Button
          type="submit"
          disabled={adicionando || !email.trim()}
          className="shrink-0 bg-amber-500 text-slate-900 hover:bg-amber-400 focus-visible:ring-amber-500"
        >
          {adicionando ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Plus className="h-4 w-4" aria-hidden />
          )}
          Adicionar
        </Button>
      </form>

      {erroForm && (
        <p role="alert" className="mt-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {erroForm}
        </p>
      )}

      {carregando ? (
        <p className={`mt-6 flex items-center gap-2 text-sm ${c.texto}`}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando assistentes...
        </p>
      ) : erro ? (
        <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {erro}{' '}
          <button
            type="button"
            onClick={recarregar}
            className="font-medium underline hover:opacity-80"
          >
            Tentar novamente
          </button>
        </p>
      ) : lista.length === 0 ? (
        <p className={`mt-6 rounded-2xl border px-4 py-8 text-center text-sm ${c.vazio}`}>
          Nenhum assistente ainda. Adicione pelo e-mail acima — a pessoa precisa ter conta na
          plataforma.
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {lista.map((v) => (
            <li
              key={v.id}
              className={`flex items-center justify-between gap-3 rounded-2xl px-5 py-4 ${c.card}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  aria-hidden
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${c.avatar}`}
                >
                  <UserRound className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium text-[#2B2926]">{v.assistant?.name || '—'}</p>
                  <p className={`truncate text-sm ${c.secundario}`}>
                    {v.assistant?.email}
                    {v.created ? ` · desde ${dataBr(v.created)}` : ''}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setParaRemover(v)}
                aria-label={`Remover assistente ${v.assistant?.name || v.assistant?.email || ''}`}
                className="shrink-0 text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                <span className="hidden md:inline">Remover</span>
              </Button>
            </li>
          ))}
        </ul>
      )}

      {/* Confirmação de remoção */}
      <AlertDialog open={!!paraRemover} onOpenChange={(o) => !o && setParaRemover(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover assistente?</AlertDialogTitle>
            <AlertDialogDescription>
              {paraRemover?.assistant?.name || paraRemover?.assistant?.email} deixará de poder
              escrever e enviar artigos em nome do colunista. Os artigos já enviados continuam
              valendo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter assistente</AlertDialogCancel>
            <AlertDialogAction
              onClick={remover}
              disabled={removendo}
              className="bg-red-600 font-semibold text-white hover:bg-red-700"
            >
              {removendo && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
