import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useRealtime } from '@/hooks/use-realtime'
import { useTrackAccess } from '@/hooks/use-track-access'
import {
  getStudentNotes,
  createStudentNote,
  updateStudentNote,
  deleteStudentNote,
  setNotePublic,
  getSharedNotes,
} from '@/services/student-notes'
import { Link, useNavigate } from 'react-router-dom'
import { StudentNote, MindMapData, User as UserType } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MindMapEditor } from '@/components/student/MindMapEditor'
import { RichTextEditor, FONT_SIZES, FONT_FAMILIES } from '@/components/RichTextEditor'
import { FormatToolButton } from '@/components/rich-text-format'
import {
  Plus,
  Trash2,
  Save,
  Notebook,
  FileText,
  Share2,
  Network,
  Globe,
  Eye,
  X,
  ChevronLeft,
  Search,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Heading1,
  Heading2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  LogOut,
  User,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { NewsPanel } from '@/components/student/NewsPanel'
import pb from '@/lib/pocketbase/client'
import '@/styles/3d-effects.css'

const emptyMindMap: MindMapData = { nodes: [], connections: [] }

/**
 * Decodifica entidades HTML (&nbsp; &amp; &lt; ...) em texto normal. Os valores
 * vêm do próprio conteúdo da nota e são sempre renderizados como TEXTO pelo
 * React (nunca como HTML), então decodificar aqui é seguro.
 */
const decodeEntities = (html: string) => {
  const el = document.createElement('textarea')
  el.innerHTML = html
  return el.value
}

const stripHtml = (html: string) =>
  decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()

export default function StudentNotebook() {
  const { user, signOut } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [notes, setNotes] = useState<StudentNote[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [mindMap, setMindMap] = useState<MindMapData>(emptyMindMap)
  const [saving, setSaving] = useState(false)
  const [sharingId, setSharingId] = useState<string | null>(null)
  const [sharedNotes, setSharedNotes] = useState<StudentNote[]>([])
  const [viewingShared, setViewingShared] = useState<StudentNote | null>(null)
  const [tab, setTab] = useState('minhas')
  const [query, setQuery] = useState('')

  useTrackAccess('Caderno Virtual')

  // Comando da toolbar: foca o contentEditable, aplica e sincroniza o HTML
  // resultante de volta ao estado (execCommand programático não dispara onInput).
  const execFormat = (command: string, value?: string) => {
    const editor = document.querySelector<HTMLElement>('[data-note-editor="true"]')
    if (editor) editor.focus()
    document.execCommand(command, false, value)
    if (editor) setContent(editor.innerHTML)
  }

  const loadNotes = useCallback(async () => {
    if (!user) return
    try {
      setNotes(await getStudentNotes(user.id))
    } catch {
      /* intentionally ignored */
    }
  }, [user])

  const loadShared = useCallback(async () => {
    try {
      setSharedNotes(await getSharedNotes())
    } catch {
      /* intentionally ignored */
    }
  }, [])

  useEffect(() => {
    loadNotes()
    loadShared()
  }, [loadNotes, loadShared])
  useRealtime('student_notes', () => {
    loadNotes()
    loadShared()
  })

  const selected = notes.find((n) => n.id === selectedId) || null

  // Busca do cabeçalho: filtra as listas no próprio front (título + conteúdo).
  const busca = query.trim().toLowerCase()
  const notaCasaBusca = (n: StudentNote) =>
    !busca ||
    (n.title || '').toLowerCase().includes(busca) ||
    stripHtml(n.content || '')
      .toLowerCase()
      .includes(busca)
  const filteredNotes = notes.filter(notaCasaBusca)
  const filteredShared = sharedNotes.filter(notaCasaBusca)

  useEffect(() => {
    if (selected) {
      setTitle(selected.title || '')
      setContent(selected.content || '')
      const raw = selected.itinerary_data as any
      setMindMap(raw && Array.isArray(raw?.nodes) ? (raw as MindMapData) : emptyMindMap)
    } else {
      setTitle('')
      setContent('')
      setMindMap(emptyMindMap)
    }
  }, [selectedId, notes])

  const handleNewNote = () => {
    setSelectedId(null)
    setTitle('')
    setContent('')
    setMindMap(emptyMindMap)
  }

  const handleSave = async () => {
    if (!user) return
    if (!title.trim() && !content.trim() && mindMap.nodes.length === 0) {
      toast({ title: 'Adicione um título ou conteúdo.', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      const payload = {
        user: user.id,
        title: title.trim() || 'Sem título',
        content,
        itinerary_data: mindMap,
      }
      if (selectedId) {
        await updateStudentNote(selectedId, payload)
      } else {
        const created = await createStudentNote(payload)
        setSelectedId(created.id)
      }
      toast({ title: 'Nota salva!' })
      await loadNotes()
    } catch {
      toast({ title: 'Erro ao salvar nota.', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!selectedId) return
    try {
      await deleteStudentNote(selectedId)
      setSelectedId(null)
      await loadNotes()
      toast({ title: 'Nota excluída.' })
    } catch {
      toast({ title: 'Erro ao excluir nota.', variant: 'destructive' })
    }
  }

  const handleToggleShare = async (noteId: string, makePublic: boolean) => {
    setSharingId(noteId)
    try {
      await setNotePublic(noteId, makePublic)
      await loadNotes()
      await loadShared()
      toast({
        title: makePublic ? 'Nota compartilhada publicamente!' : 'Compartilhamento desativado.',
      })
    } catch {
      toast({ title: 'Erro ao alterar compartilhamento.', variant: 'destructive' })
    } finally {
      setSharingId(null)
    }
  }

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })

  return (
    <div className="min-h-[calc(100dvh-56px)] bg-[#F6F3EC] text-foreground">
      <Tabs value={tab} onValueChange={setTab} className="w-full">
        {/* Cabeçalho v2 (PARTE 1A): branco com borda #E6E0D2, pílulas e busca */}
        <header className="border-b border-[#E6E0D2] bg-white px-4 py-3 md:px-6">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-3">
            {/* Esquerda: pílula "← Hub" + ícone/título/subtítulo */}
            <div className="flex min-w-0 items-center gap-3">
              <Link
                to="/plataforma"
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[#E6E0D2] bg-white px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-[#F6F3EC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Hub
              </Link>
              <div
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F0E3BC] bg-[#FDF3D7] text-[#A97F14]"
              >
                <Notebook className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate font-serif text-[22px] font-semibold leading-tight text-foreground">
                  Caderno Virtual
                </h1>
                <p className="truncate text-xs text-muted-foreground">
                  Suas anotações e mapas mentais
                </p>
              </div>
            </div>

            {/* Centro: pílula segmentada (aba ativa branca com sombra leve) */}
            <TabsList className="order-3 w-full justify-center rounded-full bg-[#F1ECE0] p-1 sm:order-none sm:w-auto">
              <TabsTrigger
                value="minhas"
                className="rounded-full px-5 py-1.5 text-sm font-medium text-muted-foreground data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                Minhas notas
              </TabsTrigger>
              <TabsTrigger
                value="compartilhadas"
                className="rounded-full px-5 py-1.5 text-sm font-medium text-muted-foreground data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                Compartilhadas
              </TabsTrigger>
            </TabsList>

            {/* Direita: busca em pílula + botão amarelo "+ Nova nota" + avatar com menu */}
            <div className="ml-auto flex items-center gap-3">
              <div className="relative w-full sm:w-[220px] lg:w-[300px]">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Buscar nas notas"
                  placeholder="Buscar nas notas..."
                  className="h-10 rounded-full border-[#E6E0D2] bg-white pl-10 pr-4 text-sm"
                />
              </div>
              <Button
                onClick={handleNewNote}
                className="h-10 shrink-0 rounded-full bg-[#FBBF2D] px-5 text-sm font-semibold text-[#1C1B18] shadow-sm hover:bg-[#EFAF16] hover:text-[#1C1B18]"
              >
                <Plus className="mr-1.5 h-4 w-4" /> Nova nota
              </Button>

              {/* Avatar com o mesmo menu do layout (Meu Perfil / Sair), já que
                  a barra antiga do topo fica escondida nesta rota */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Menu do usuário: ${user?.name || ''}`}
                    className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Avatar className="h-9 w-9 border border-[#E6E0D2]">
                      {user?.avatar ? (
                        <AvatarImage
                          src={pb.files.getUrl(user, user.avatar)}
                          alt={user.name}
                          className="object-cover"
                        />
                      ) : null}
                      <AvatarFallback className="bg-[#FDBE2D] text-xs font-bold text-[#1C1B18]">
                        {user?.name?.charAt(0).toUpperCase() || '?'}
                      </AvatarFallback>
                    </Avatar>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => navigate('/plataforma/perfil')}>
                    <User className="mr-2 h-4 w-4" /> Meu Perfil
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      signOut()
                      navigate('/')
                    }}
                  >
                    <LogOut className="mr-2 h-4 w-4" /> Sair
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1376px] px-4 py-6 md:px-6">
          <TabsContent value="minhas" className="m-0">
            {/* Corpo v2 (PARTE 1B): 290px | 1fr | 290px, gap 24px; empilha no celular */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[290px_1fr_290px]">
              {/* ESQUERDA — Minhas notas */}
              <aside aria-label="Minhas notas" className="min-w-0">
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h2 className="font-serif text-lg font-bold text-foreground">Minhas notas</h2>
                  <span className="shrink-0 rounded-full bg-[#F1ECE0] px-2.5 py-0.5 text-xs font-semibold text-[#7F7869]">
                    {filteredNotes.length}
                  </span>
                </div>
                <div className="max-h-[70dvh] space-y-3 overflow-y-auto pr-1">
                  {filteredNotes.length === 0 ? (
                    <div className="rounded-[14px] border border-[#E6E0D2] bg-white px-4 py-10 text-center">
                      <Notebook
                        aria-hidden="true"
                        className="mx-auto mb-2 h-6 w-6 text-[#B9B2A0]"
                      />
                      <p className="text-sm text-muted-foreground">
                        {notes.length === 0 ? 'Nenhuma nota ainda.' : 'Nada encontrado na busca.'}
                      </p>
                    </div>
                  ) : (
                    filteredNotes.map((n) => {
                      const aberta = selectedId === n.id
                      const trecho = stripHtml(n.content || '')
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => setSelectedId(n.id)}
                          aria-current={aberta ? 'true' : undefined}
                          className={cn(
                            'w-full rounded-[14px] border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            aberta
                              ? 'border-[#F1DDA6] bg-[#FFF6DC]'
                              : 'border-[#E6E0D2] bg-white hover:border-[#D8D0BC]',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">
                              {n.title || 'Sem título'}
                            </p>
                            <span className="shrink-0 text-[11px] tabular-nums text-[#7F7869]">
                              {formatDate(n.updated)}
                            </span>
                          </div>
                          {trecho && (
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#7F7869]">
                              {trecho}
                            </p>
                          )}
                          {n.is_public && (
                            <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#E3F1E9] px-2 py-0.5 text-[10px] font-semibold text-[#1F6B4A]">
                              <Globe className="h-3 w-3" aria-hidden="true" /> Compartilhada
                            </span>
                          )}
                        </button>
                      )
                    })
                  )}
                </div>
              </aside>

              {/* CENTRO — Folha do editor */}
              <section
                aria-label="Editor da nota"
                className="min-w-0 rounded-[20px] bg-white shadow-[0_1px_3px_rgba(31,58,46,0.06),0_8px_24px_rgba(31,58,46,0.08)]"
              >
                <Tabs defaultValue="texto" className="flex h-full flex-col">
                  {/* Topo da folha: pílula Texto | Mapa mental + ações */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-10 md:px-12 md:pt-7">
                    <TabsList className="rounded-full bg-[#F1ECE0] p-1">
                      <TabsTrigger
                        value="texto"
                        className="rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                      >
                        <FileText className="mr-1.5 h-4 w-4" aria-hidden="true" /> Texto
                      </TabsTrigger>
                      <TabsTrigger
                        value="mapa"
                        className="rounded-full px-4 py-1.5 text-sm font-medium text-muted-foreground data-[state=active]:bg-white data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                      >
                        <Network className="mr-1.5 h-4 w-4" aria-hidden="true" /> Mapa mental
                      </TabsTrigger>
                    </TabsList>

                    <div className="flex shrink-0 items-center gap-2">
                      {selectedId && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={sharingId === selectedId}
                            onClick={() => handleToggleShare(selectedId, !selected?.is_public)}
                            className={cn(
                              'h-8 rounded-full border px-3 text-xs font-semibold',
                              selected?.is_public
                                ? 'border-[#1F6B4A]/30 bg-[#E3F1E9] text-[#1F6B4A]'
                                : 'border-[#E6E0D2] text-foreground hover:bg-[#F6F3EC]',
                            )}
                            title={
                              selected?.is_public
                                ? 'Desativar compartilhamento'
                                : 'Compartilhar publicamente'
                            }
                          >
                            {sharingId === selectedId ? (
                              '...'
                            ) : (
                              <>
                                <Share2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                                {selected?.is_public ? 'Compartilhada' : 'Compartilhar'}
                              </>
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={handleDelete}
                            className="h-8 w-8 rounded-full text-[#B4472E] hover:bg-[#FAE7E1]"
                            title="Excluir"
                            aria-label="Excluir nota"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </>
                      )}
                      <Button
                        onClick={handleSave}
                        disabled={saving}
                        className="h-8 rounded-full bg-[#1F3A2E] px-4 text-xs font-semibold text-white hover:bg-[#17784F]"
                        title="Salvar"
                      >
                        <Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        {saving ? 'Salvando...' : 'Salvar'}
                      </Button>
                    </div>
                  </div>

                  {/* Título editável em Playfair, sem caixa */}
                  <div className="px-5 pt-4 sm:px-10 md:px-12">
                    <Input
                      placeholder="Título da nota..."
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      aria-label="Título da nota"
                      className="h-auto rounded-none border-none bg-transparent px-0 font-serif text-2xl font-semibold text-foreground shadow-none placeholder:text-[#B9B2A0] focus-visible:ring-0 md:text-[38px] md:leading-tight"
                    />
                  </div>

                  {/* Barra de formatação + conteúdo */}
                  <TabsContent
                    value="texto"
                    className="m-0 min-w-0 flex-1 px-5 pb-8 sm:px-10 md:px-12"
                  >
                    <div className="max-w-[720px]">
                      {/* Barra de formatação compacta, arredondada, fora do contentEditable.
                          rounded-[14px] (não pill): permite quebrar em 2 linhas (flex-wrap) */}
                      <div className="mb-3 flex flex-wrap items-center gap-1 rounded-[14px] border border-[#E6E0D2] bg-[#FBFAF6] px-2 py-1">
                        <FormatToolButton title="Negrito" onClick={() => execFormat('bold')}>
                          <Bold className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton title="Itálico" onClick={() => execFormat('italic')}>
                          <Italic className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton
                          title="Sublinhado"
                          onClick={() => execFormat('underline')}
                        >
                          <Underline className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <div className="mx-1 h-5 w-px bg-[#E6E0D2]" aria-hidden="true" />
                        <FormatToolButton
                          title="Título 1"
                          onClick={() => execFormat('formatBlock', 'H1')}
                        >
                          <Heading1 className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton
                          title="Título 2"
                          onClick={() => execFormat('formatBlock', 'H2')}
                        >
                          <Heading2 className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <div className="mx-1 h-5 w-px bg-[#E6E0D2]" aria-hidden="true" />
                        <FormatToolButton
                          title="Lista com marcadores"
                          onClick={() => execFormat('insertUnorderedList')}
                        >
                          <List className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton
                          title="Lista numerada"
                          onClick={() => execFormat('insertOrderedList')}
                        >
                          <ListOrdered className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <div className="mx-1 h-5 w-px bg-[#E6E0D2]" aria-hidden="true" />
                        <FormatToolButton
                          title="Alinhar à esquerda"
                          onClick={() => execFormat('justifyLeft')}
                        >
                          <AlignLeft className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton
                          title="Centralizar"
                          onClick={() => execFormat('justifyCenter')}
                        >
                          <AlignCenter className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton
                          title="Alinhar à direita"
                          onClick={() => execFormat('justifyRight')}
                        >
                          <AlignRight className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <div className="mx-1 h-5 w-px bg-[#E6E0D2]" aria-hidden="true" />
                        <Select onValueChange={(v) => execFormat('fontSize', v)}>
                          <SelectTrigger
                            aria-label="Tamanho da fonte"
                            className="h-8 w-[108px] rounded-full border-none bg-white text-xs text-[#5C574B] shadow-none hover:bg-[#F1ECE0]"
                          >
                            <SelectValue placeholder="Tamanho" />
                          </SelectTrigger>
                          <SelectContent>
                            {FONT_SIZES.map((s) => (
                              <SelectItem key={s.value} value={s.value}>
                                {s.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Select onValueChange={(v) => execFormat('fontName', v)}>
                          <SelectTrigger
                            aria-label="Fonte do texto"
                            className="h-8 w-[130px] rounded-full border-none bg-white text-xs text-[#5C574B] shadow-none hover:bg-[#F1ECE0]"
                          >
                            <SelectValue placeholder="Fonte" />
                          </SelectTrigger>
                          <SelectContent>
                            {FONT_FAMILIES.map((f) => (
                              <SelectItem key={f.value} value={f.value}>
                                {f.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <label
                          className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs font-medium text-[#5C574B] transition-colors hover:bg-[#F1ECE0]"
                          title="Cor do texto"
                        >
                          Cor
                          <input
                            type="color"
                            aria-label="Cor do texto"
                            onChange={(e) => execFormat('foreColor', e.target.value)}
                            className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent"
                          />
                        </label>
                      </div>
                      <RichTextEditor
                        value={content}
                        onChange={setContent}
                        variant="plain"
                        hideToolbar
                        editorRef={(el) => {
                          if (el) el.dataset.noteEditor = 'true'
                        }}
                      />
                    </div>
                  </TabsContent>
                  <TabsContent value="mapa" className="m-0 flex-1 px-5 pb-8 sm:px-10 md:px-12">
                    <MindMapEditor data={mindMap} onChange={setMindMap} />
                  </TabsContent>
                </Tabs>
              </section>

              {/* DIREITA — Notícias de SST */}
              <aside className="min-w-0">
                <NewsPanel />
              </aside>
            </div>
          </TabsContent>

          <TabsContent value="compartilhadas" className="m-0">
            <SharedNotesList
              notes={filteredShared}
              currentUserId={user?.id}
              onView={setViewingShared}
            />
          </TabsContent>
        </div>
      </Tabs>

      {viewingShared && (
        <SharedNoteModal note={viewingShared} onClose={() => setViewingShared(null)} />
      )}
    </div>
  )
}

function SharedNotesList({
  notes,
  currentUserId,
  onView,
}: {
  notes: StudentNote[]
  currentUserId?: string
  onView: (n: StudentNote) => void
}) {
  if (notes.length === 0) {
    return (
      <div className="rounded-[14px] border border-[#E6E0D2] bg-white px-4 py-16 text-center">
        <Globe className="mx-auto mb-4 h-12 w-12 text-[#B9B2A0]" aria-hidden="true" />
        <h3 className="font-serif text-lg font-semibold text-foreground">
          Nenhuma nota compartilhada ainda
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Compartilhe uma de suas notas para que outros alunos possam se inspirar.
        </p>
      </div>
    )
  }
  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
      {notes.map((n) => {
        const author = n.expand?.user as UserType | undefined
        const preview = stripHtml(n.content || '')
        return (
          <div
            key={n.id}
            className="flex flex-col rounded-[14px] border border-[#E6E0D2] bg-white p-5 transition-colors hover:border-[#D8D0BC]"
          >
            <div className="mb-3 flex items-center gap-2.5">
              <Avatar className="h-8 w-8">
                {author?.avatar ? (
                  <AvatarImage src={pb.files.getUrl(author, author.avatar)} alt={author.name} />
                ) : null}
                <AvatarFallback className="bg-[#E3F1E9] text-xs font-bold text-[#1F6B4A]">
                  {author?.name?.charAt(0).toUpperCase() || '?'}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  {author?.name || 'Aluno'}
                </p>
                {n.shared_at && (
                  <p className="text-xs text-[#7F7869]">{formatDateShort(n.shared_at)}</p>
                )}
              </div>
            </div>
            <h3 className="mb-2 line-clamp-2 font-serif text-base font-semibold text-foreground">
              {n.title || 'Sem título'}
            </h3>
            <p className="flex-1 text-sm leading-relaxed text-[#7F7869] line-clamp-4">
              {preview || 'Sem conteúdo textual.'}
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-[#E6E0D2] pt-3">
              {currentUserId === n.user ? (
                <span className="flex items-center gap-1 text-xs font-semibold text-[#1F6B4A]">
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" /> Sua nota
                </span>
              ) : (
                <span className="text-xs text-[#7F7869]">Nota pública</span>
              )}
              <Button
                variant="outline"
                onClick={() => onView(n)}
                className="h-9 rounded-full border-[#E6E0D2] bg-white px-4 text-xs font-semibold text-foreground hover:bg-[#F6F3EC]"
              >
                <Eye className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Ler
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SharedNoteModal({ note, onClose }: { note: StudentNote; onClose: () => void }) {
  const author = note.expand?.user as UserType | undefined
  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={note.title || 'Nota compartilhada'}
        className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] border border-[#E6E0D2] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E6E0D2] p-5">
          <div className="min-w-0">
            <h2 className="line-clamp-2 font-serif text-xl font-semibold text-foreground">
              {note.title || 'Sem título'}
            </h2>
            <div className="mt-2 flex items-center gap-2">
              <Avatar className="h-6 w-6">
                {author?.avatar ? (
                  <AvatarImage src={pb.files.getUrl(author, author.avatar)} alt={author.name} />
                ) : null}
                <AvatarFallback className="bg-[#E3F1E9] text-[10px] font-bold text-[#1F6B4A]">
                  {author?.name?.charAt(0).toUpperCase() || '?'}
                </AvatarFallback>
              </Avatar>
              <span className="text-sm text-[#7F7869]">{author?.name || 'Aluno'}</span>
              {note.shared_at && (
                <span className="text-xs text-[#7F7869]">· {formatDateShort(note.shared_at)}</span>
              )}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-8 w-8 shrink-0 rounded-full"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
        <div
          className="max-w-none flex-1 overflow-y-auto p-5 text-[15px] leading-relaxed text-foreground"
          dangerouslySetInnerHTML={{ __html: note.content || '<p>Sem conteúdo.</p>' }}
        />
      </div>
    </div>
  )
}

function formatDateShort(d: string) {
  return new Date(d).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}
