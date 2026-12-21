import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FileText,
  Loader2,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  UserRoundCog,
  Users,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
  adicionarColunista,
  buscarNaoColunistas,
  errMessage,
  listarColunistas,
  removerColunista,
  renomearColuna,
  type ColunistaAdmin,
} from '@/services/admin-colunistas'
import type { User } from '@/types'
import ArtigosTab from '@/components/admin/ArtigosTab'
import { AssistentesSheet } from '@/components/admin/AssistentesSheet'

// ---------------------------------------------------------------------------
// /admin/colunistas — passo 4A (admin). Aba "Colunistas" é a funcional:
// busca, lista (nome da coluna, aceite do termo, nº de artigos), adicionar,
// renomear e remover (com confirmação). Aba "Artigos" fica "Em breve".
// ---------------------------------------------------------------------------

type Aba = 'colunistas' | 'artigos'

function dataCurta(iso: string | null | undefined): string {
  if (!iso) return ''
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

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  return (
    (partes[0][0] || '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')
  ).toUpperCase()
}

export default function AdminColunistas() {
  const { toast } = useToast()
  const [aba, setAba] = useState<Aba>('colunistas')

  // ---- lista de colunistas ----
  const [colunistas, setColunistas] = useState<ColunistaAdmin[]>([])
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const buscaDebRef = useRef<string>('')
  const [erro, setErro] = useState<string | null>(null)

  // ---- adicionar ----
  const [dialogAdicionar, setDialogAdicionar] = useState(false)
  const [buscaUsuario, setBuscaUsuario] = useState('')
  const [candidatos, setCandidatos] = useState<User[]>([])
  const [buscandoCandidatos, setBuscandoCandidatos] = useState(false)
  const [selecionado, setSelecionado] = useState<User | null>(null)
  const [nomeColuna, setNomeColuna] = useState('')
  const [salvando, setSalvando] = useState(false)

  // ---- renomear ----
  const [renomeando, setRenomeando] = useState<ColunistaAdmin | null>(null)
  const [novoNomeColuna, setNovoNomeColuna] = useState('')

  // ---- remover ----
  const [removendo, setRemovendo] = useState<ColunistaAdmin | null>(null)
  const [excluindo, setExcluindo] = useState(false)

  // ---- assistentes (painel lateral, passo 2A) ----
  const [assistentesDe, setAssistentesDe] = useState<ColunistaAdmin | null>(null)

  const recarregar = useCallback(async (termo: string) => {
    setCarregando(true)
    setErro(null)
    try {
      setColunistas(await listarColunistas(termo))
    } catch (err) {
      setErro(errMessage(err))
      setColunistas([])
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    recarregar('')
  }, [recarregar])

  // Busca com debounce simples (400ms) na própria aba.
  useEffect(() => {
    const t = setTimeout(() => {
      if (buscaDebRef.current === busca) return
      buscaDebRef.current = busca
      recarregar(busca)
    }, 400)
    return () => clearTimeout(t)
  }, [busca, recarregar])

  // ---- busca de candidatos no dialog Adicionar (debounce 400ms) ----
  useEffect(() => {
    if (!dialogAdicionar) return
    const t = setTimeout(() => {
      setBuscandoCandidatos(true)
      buscarNaoColunistas(buscaUsuario)
        .then(setCandidatos)
        .catch(() => setCandidatos([]))
        .finally(() => setBuscandoCandidatos(false))
    }, 400)
    return () => clearTimeout(t)
  }, [buscaUsuario, dialogAdicionar])

  const abrirAdicionar = () => {
    setSelecionado(null)
    setBuscaUsuario('')
    setNomeColuna('')
    setCandidatos([])
    setDialogAdicionar(true)
  }

  const salvarNovo = async () => {
    if (!selecionado || !nomeColuna.trim()) return
    setSalvando(true)
    try {
      await adicionarColunista(selecionado.id, nomeColuna)
      toast({
        title: 'Colunista adicionado',
        description: `${selecionado.name} agora é colunista.`,
      })
      setDialogAdicionar(false)
      recarregar(buscaDebRef.current)
    } catch (err) {
      toast({
        title: 'Erro',
        description: errMessage(err) || 'Não foi possível adicionar o colunista.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const salvarRenome = async () => {
    if (!renomeando || !novoNomeColuna.trim()) return
    setSalvando(true)
    try {
      await renomearColuna(renomeando.id, novoNomeColuna)
      toast({ title: 'Nome da coluna atualizado' })
      setRenomeando(null)
      recarregar(buscaDebRef.current)
    } catch (err) {
      toast({
        title: 'Erro',
        description: errMessage(err) || 'Não foi possível renomear a coluna.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const confirmarRemocao = async () => {
    if (!removendo) return
    setExcluindo(true)
    try {
      await removerColunista(removendo.id)
      toast({ title: 'Colunista removido', description: `${removendo.name} saiu da lista.` })
      setRemovendo(null)
      recarregar(buscaDebRef.current)
    } catch (err) {
      toast({
        title: 'Erro',
        description: errMessage(err) || 'Não foi possível remover o colunista.',
        variant: 'destructive',
      })
    } finally {
      setExcluindo(false)
    }
  }

  const termoBuscaAtivo = useMemo(() => busca.trim().length > 0, [busca])

  const colunasFiltradas = useMemo(() => {
    if (!termoBuscaAtivo) return colunistas
    const q = busca.trim().toLowerCase()
    return colunistas.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.column_name.toLowerCase().includes(q),
    )
  }, [colunistas, termoBuscaAtivo, busca])

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-bold text-slate-900 md:text-3xl">Colunistas</h2>
          <p className="mt-1 text-sm text-slate-500">
            Gerencie quem escreve colunas na Revista Educação SST.
          </p>
        </div>
        {aba === 'colunistas' && (
          <Button
            type="button"
            onClick={abrirAdicionar}
            className="inline-flex items-center gap-2 bg-amber-500 text-slate-900 hover:bg-amber-400 focus-visible:ring-amber-500"
          >
            <UserPlus className="h-4 w-4" aria-hidden />
            Adicionar colunista
          </Button>
        )}
      </div>

      {/* Abas */}
      <div
        role="tablist"
        aria-label="Seções de colunistas"
        className="flex gap-1 border-b border-slate-200"
      >
        {[
          { id: 'colunistas' as const, label: 'Colunistas', icon: Users },
          { id: 'artigos' as const, label: 'Artigos', icon: FileText },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={aba === t.id}
            onClick={() => setAba(t.id)}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
              aba === t.id
                ? 'border-amber-500 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <t.icon className="h-4 w-4" aria-hidden />
            {t.label}
          </button>
        ))}
      </div>

      {aba === 'artigos' ? (
        <ArtigosTab colunistas={colunistas} />
      ) : (
        <>
          {/* Busca */}
          <div className="relative max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <Input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, e-mail ou coluna"
              aria-label="Buscar colunistas"
              className="pl-9"
            />
          </div>

          {/* Lista */}
          {carregando ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando colunistas...
            </p>
          ) : erro ? (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erro}</p>
          ) : colunasFiltradas.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-300" aria-hidden />
              <p className="mt-4 font-medium text-slate-700">
                {termoBuscaAtivo
                  ? 'Nenhum colunista encontrado para essa busca.'
                  : 'Nenhum colunista ainda.'}
              </p>
              {!termoBuscaAtivo && (
                <p className="mt-1 text-sm text-slate-500">
                  Use “Adicionar colunista” para escolher um usuário e definir o nome da coluna.
                </p>
              )}
            </div>
          ) : (
            <ul className="space-y-3">
              {colunasFiltradas.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      aria-hidden
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-800"
                    >
                      {iniciais(c.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">
                        {c.column_name || '(sem nome de coluna)'}
                      </p>
                      <p className="truncate text-sm text-slate-500">
                        {c.name} · {c.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:shrink-0">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        c.columnist_terms_accepted_at
                          ? 'bg-green-100 text-green-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {c.columnist_terms_accepted_at
                        ? `Termo aceito em ${dataCurta(c.columnist_terms_accepted_at)}`
                        : 'Termo pendente'}
                    </span>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                      {c.totalArtigos} {c.totalArtigos === 1 ? 'artigo' : 'artigos'}
                    </span>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAssistentesDe(c)}
                      aria-label={`Gerenciar assistentes de ${c.name}`}
                      className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900"
                    >
                      <UserRoundCog className="h-4 w-4" aria-hidden />
                      <span className="hidden md:inline">Assistentes</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setRenomeando(c)
                        setNovoNomeColuna(c.column_name)
                      }}
                      aria-label={`Editar nome da coluna de ${c.name}`}
                      className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900"
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                      <span className="hidden md:inline">Editar</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setRemovendo(c)}
                      aria-label={`Remover colunista ${c.name}`}
                      className="inline-flex items-center gap-1.5 text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                      <span className="hidden md:inline">Remover</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* Dialog: Adicionar colunista */}
      <Dialog
        open={dialogAdicionar}
        onOpenChange={(aberto) => {
          if (!aberto) setDialogAdicionar(false)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Adicionar colunista</DialogTitle>
            <DialogDescription>
              Escolha um usuário e defina o nome da coluna dele.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="busca-usuario">Buscar usuário</Label>
              <Input
                id="busca-usuario"
                type="search"
                autoComplete="off"
                value={buscaUsuario}
                onChange={(e) => setBuscaUsuario(e.target.value)}
                placeholder="Nome ou e-mail"
              />
            </div>

            <div className="space-y-2">
              <Label>Usuário</Label>
              {buscandoCandidatos ? (
                <p className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Buscando usuários...
                </p>
              ) : candidatos.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
                  {buscaUsuario.trim()
                    ? 'Nenhum usuário encontrado (fora dos colunistas atuais).'
                    : 'Digite para buscar usuários.'}
                </p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-1">
                  {candidatos.map((u) => (
                    <li key={u.id}>
                      <button
                        type="button"
                        onClick={() => setSelecionado(u)}
                        aria-pressed={selecionado?.id === u.id}
                        className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                          selecionado?.id === u.id
                            ? 'bg-amber-100 text-amber-900'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <span className="block font-medium text-slate-900">{u.name}</span>
                        <span className="block text-xs text-slate-500">{u.email}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="nome-coluna">Nome da coluna</Label>
              <Input
                id="nome-coluna"
                value={nomeColuna}
                onChange={(e) => setNomeColuna(e.target.value)}
                maxLength={200}
                placeholder="Ex.: Gestão de SST na prática"
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogAdicionar(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={salvarNovo}
              disabled={!selecionado || !nomeColuna.trim() || salvando}
              className="bg-amber-500 text-slate-900 hover:bg-amber-400 focus-visible:ring-amber-500"
            >
              {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog: Renomear coluna */}
      <Dialog
        open={!!renomeando}
        onOpenChange={(aberto) => {
          if (!aberto) setRenomeando(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar nome da coluna</DialogTitle>
            <DialogDescription>
              Coluna de {renomeando?.name} ({renomeando?.email}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="renomear-coluna">Nome da coluna</Label>
            <Input
              id="renomear-coluna"
              value={novoNomeColuna}
              onChange={(e) => setNovoNomeColuna(e.target.value)}
              maxLength={200}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRenomeando(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={salvarRenome}
              disabled={!novoNomeColuna.trim() || salvando}
              className="bg-amber-500 text-slate-900 hover:bg-amber-400 focus-visible:ring-amber-500"
            >
              {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação: Remover colunista */}
      <AlertDialog
        open={!!removendo}
        onOpenChange={(aberto) => {
          if (!aberto) setRemovendo(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover colunista?</AlertDialogTitle>
            <AlertDialogDescription>
              {removendo?.name} deixará de ser colunista (o nome da coluna e os artigos ficam
              preservados). O acesso a “Minha coluna” será bloqueado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter colunista</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmarRemocao}
              disabled={excluindo}
              className="bg-red-600 font-semibold text-white hover:bg-red-700"
            >
              {excluindo && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Painel lateral: assistentes do colunista da linha (passo 2A) */}
      <AssistentesSheet
        colunista={assistentesDe}
        open={!!assistentesDe}
        onClose={() => setAssistentesDe(null)}
      />
    </div>
  )
}
