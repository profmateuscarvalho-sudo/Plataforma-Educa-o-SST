import { useEffect, useState, useCallback } from 'react'
import { useNoteAutoSave, autoSaveLabel } from '@/hooks/use-note-autosave'
import { useAuth } from '@/hooks/use-auth'
import { useRealtime } from '@/hooks/use-realtime'
import { useTrackAccess } from '@/hooks/use-track-access'
import {
  getStudentNotes,
  createStudentNote,
  updateStudentNote,
  deleteStudentNote,
  setNotePinned,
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
  Pin,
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
 ListChecks,
 Highlighter,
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

/** Nota é "mapa mental" quando tem nós no itinerary_data; senão, é texto. */
const ehMapa = (n: StudentNote) => {
  const raw = n.itinerary_data as MindMapData | null | undefined
  return !!raw && Array.isArray(raw.nodes) && raw.nodes.length > 0
}

type AutoSaveState = { status: 'idle' | 'dirty' | 'saving' | 'saved'; at?: string }

/** Item da lista de tarefas inserido pela toolbar (caixinha marcável no texto). */
const TASK_ITEM_HTML =
 '<div class="note-task"><input type="checkbox" class="note-task-check" /> <span>Tarefa</span></div>'

type NotaFiltro = 'todas' | 'texto' | 'mapas' | 'fixadas'

const FILTROS: { value: NotaFiltro; label: string }[] = [
  { value: 'todas', label: 'Todas' },
  { value: 'texto', label: 'Texto' },
  { value: 'mapas', label: 'Mapas' },
  { value: 'fixadas', label: 'Fixadas' },
]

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
  const [filtro, setFiltro] = useState<NotaFiltro>('todas')
  const [tags, setTags] = useState<string[]>([])
  const [tagDraft, setTagDraft] = useState('')
  const [addingTag, setAddingTag] = useState(false)
  const [pinningId, setPinningId] = useState<string | null>(null)
 const [autoSave, setAutoSave] = useState<AutoSaveState>({ status: 'idle' })
 const autoSaveTimer = useRef<number | null>(null)
 const autoSaveSeq = useRef(0)

  useTrackAccess('Caderno Virtual')

  // Comando da toolbar: foca o contentEditable, aplica e sincroniza o HTML
  // resultante de volta ao estado (execCommand programático não dispara onInput).
  const execFormat = (command: string, value?: string) => {
    const editor = document.querySelector<HTMLElement>('[data-note-editor="true"]')
    if (editor) editor.focus()
    document.execCommand(command, false, value)
   if (editor) setContent(editor.innerHTML)
   scheduleAutoSave()
 }

 // Salva sozinha 2s após a última alteração (PARTE 2B). Guarda o horário para
 // o indicador "Salvo às HH:MM"; erros ficam silenciosos — o Salvar manual
 // continua disponível e mostra o toast de erro.
 const scheduleAutoSave = useCallback(() => {
   if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current)
   const seq = ++autoSaveSeq.current
   setAutoSave({ status: 'dirty' })
   autoSaveTimer.current = window.setTimeout(async () => {
     setAutoSave({ status: 'saving' })
     try {
       await runSave(true)
       if (seq !== autoSaveSeq.current) return
       setAutoSave({
         status: 'saved',
         at: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
       })
     } catch {
       if (seq !== autoSaveSeq.current) return
       setAutoSave({ status: 'idle' })
     }
   }, 2000)
 }, [])

 const autoSaveLabel =
   autoSave.status === 'saving'
     ? 'Salvando…'
     : autoSave.status === 'saved'
       ? `Salvo às ${autoSave.at}`
       : null

  // Delegação de eventos: o clique na caixinha da tarefa acontece DENTRO do
  // contentEditable (o React não o enxerga). O clique marca/desmarca a caixinha
  // e o estado `content` é sincronizado com o HTML atual do editor.
  const onEditorChange = useCallback((e: Event) => {
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT') {
      const editor = document.querySelector<HTMLElement>('[data-note-editor="true"]')
      if (editor) setContent(editor.innerHTML)
      scheduleAutoSave()
    }
  }, [])

  // Limpa o timer do autosave no desmonte.
  useEffect(
    () => () => {
      if (autoSaveTimer.current) window.clearTimeout(autoSaveTimer.current)
    },
   [],
  )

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

  // Busca do cabeçalho: filtra as listas no próprio front (título + conteúdo + etiquetas).
  const busca = query.trim().toLowerCase()
  const notaCasaBusca = (n: StudentNote) =>
    !busca ||
    (n.title || '').toLowerCase().includes(busca) ||
    stripHtml(n.content || '')
      .toLowerCase()
      .includes(busca) ||
    (n.tags || []).some((t) => t.toLowerCase().includes(busca))
  const casaFiltro = (n: StudentNote) => {
    if (filtro === 'fixadas') return !!n.pinned
    if (filtro === 'mapas') return ehMapa(n)
    if (filtro === 'texto') return !ehMapa(n)
    return true
  }
  // Fixadas primeiro, mantendo a ordem de atualização dentro de cada grupo.
  const filteredNotes = notes
    .filter((n) => notaCasaBusca(n) && casaFiltro(n))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const filteredShared = sharedNotes.filter(notaCasaBusca)

  // Tab interna da folha ('texto' | 'mapa') — controlada para que o atalho
  // "+ Novo mapa mental" abra a nova nota direto no modo Mapa mental.
  const [focusArea, setFocusArea] = useState('texto')

  useEffect(() => {
    if (selected) {
      setTitle(selected.title || '')
      setContent(selected.content || '')
      const raw = selected.itinerary_data as any
      setMindMap(raw && Array.isArray(raw?.nodes) ? (raw as MindMapData) : emptyMindMap)
      setTags(Array.isArray(selected.tags) ? selected.tags : [])
    } else {
      setTitle('')
      setContent('')
      setMindMap(emptyMindMap)
      setTags([])
    }
  }, [selectedId, notes])

  const handleNewNote = () => {
    setSelectedId(null)
    setTitle('')
    setContent('')
    setMindMap(emptyMindMap)
    setTags([])
  }

  // Atalho da lista: limpa o formulário e abre direto no modo Mapa mental
  // (salva em cima do mesmo fluxo: vira nota só quando o aluno salva).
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

  // Busca do cabeçalho: filtra as listas no próprio front (título + conteúdo + etiquetas).
  const busca = query.trim().toLowerCase()
  const notaCasaBusca = (n: StudentNote) =>
    !busca ||
    (n.title || '').toLowerCase().includes(busca) ||
    stripHtml(n.content || '')
      .toLowerCase()
      .includes(busca) ||
    (n.tags || []).some((t) => t.toLowerCase().includes(busca))
  const casaFiltro = (n: StudentNote) => {
    if (filtro === 'fixadas') return !!n.pinned
    if (filtro === 'mapas') return ehMapa(n)
    if (filtro === 'texto') return !ehMapa(n)
    return true
  }
  // Fixadas primeiro, mantendo a ordem de atualização dentro de cada grupo.
  const filteredNotes = notes
    .filter((n) => notaCasaBusca(n) && casaFiltro(n))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const filteredShared = sharedNotes.filter(notaCasaBusca)

  // Tab interna da folha ('texto' | 'mapa') — controlada para que o atalho
  // "+ Novo mapa mental" abra a nova nota direto no modo Mapa mental.
  const [focusArea, setFocusArea] = useState('texto')

  useEffect(() => {
    if (selected) {
      setTitle(selected.title || '')
      setContent(selected.content || '')
      const raw = selected.itinerary_data as any
      setMindMap(raw && Array.isArray(raw?.nodes) ? (raw as MindMapData) : emptyMindMap)
      setTags(Array.isArray(selected.tags) ? selected.tags : [])
    } else {
      setTitle('')
      setContent('')
      setMindMap(emptyMindMap)
      setTags([])
    }
  }, [selectedId, notes])

  const handleNewNote = () => {
    setSelectedId(null)
    setTitle('')
    setContent('')
    setMindMap(emptyMindMap)
    setTags([])
  }

  // Atalho da lista: limpa o formulário e abre direto no modo Mapa mental
  // (salva em cima do mesmo fluxo: vira nota só quando o aluno salva).
  const handleNewMindMap = () => {
    handleNewNote()
    setFocusArea('mapa')
  }

  const handleSave = async () => {
    if (!user) return
    if (!title.trim() && !content.trim() && mindMap.nodes.length === 0) {
      toast({ title: 'Adicione um título ou conteúdo.', variant: 'destructive' })
      return
    }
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

  // Busca do cabeçalho: filtra as listas no próprio front (título + conteúdo + etiquetas).
  const busca = query.trim().toLowerCase()
  const notaCasaBusca = (n: StudentNote) =>
    !busca ||
    (n.title || '').toLowerCase().includes(busca) ||
    stripHtml(n.content || '')
      .toLowerCase()
      .includes(busca) ||
    (n.tags || []).some((t) => t.toLowerCase().includes(busca))
  const casaFiltro = (n: StudentNote) => {
    if (filtro === 'fixadas') return !!n.pinned
    if (filtro === 'mapas') return ehMapa(n)
    if (filtro === 'texto') return !ehMapa(n)
    return true
  }
  // Fixadas primeiro, mantendo a ordem de atualização dentro de cada grupo.
  const filteredNotes = notes
    .filter((n) => notaCasaBusca(n) && casaFiltro(n))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const filteredShared = sharedNotes.filter(notaCasaBusca)

  // Tab interna da folha ('texto' | 'mapa') — controlada para que o atalho
  // "+ Novo mapa mental" abra a nova nota direto no modo Mapa mental.
  const [focusArea, setFocusArea] = useState('texto')

  useEffect(() => {
    if (selected) {
      setTitle(selected.title || '')
      setContent(selected.content || '')
      const raw = selected.itinerary_data as any
      setMindMap(raw && Array.isArray(raw?.nodes) ? (raw as MindMapData) : emptyMindMap)
      setTags(Array.isArray(selected.tags) ? selected.tags : [])
    } else {
      setTitle('')
      setContent('')
      setMindMap(emptyMindMap)
      setTags([])
    }
  }, [selectedId, notes])

  const handleNewNote = () => {
    setSelectedId(null)
    setTitle('')
    setContent('')
    setMindMap(emptyMindMap)
    setTags([])
  }

  // Atalho da lista: limpa o formulário e abre direto no modo Mapa mental
  // (salva em cima do mesmo fluxo: vira nota só quando o aluno salva).
  const handleNewMindMap = () => {
    handleNewNote()
    setFocusArea('mapa')
  }

  const handleSave = async () => {
    if (!user) return
    if (!title.trim() && !content.trim() && mindMap.nodes.length === 0) {
      toast({ title: 'Adicione um título ou conteúdo.', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      // Etiquetas: texto curto, sem duplicadas (comparação sem maiúsculas), máx. 10.
      const tagsLimpas = Array.from(
        new Map(
          tags
            .map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 40))
            .filter(Boolean)
            .map((t) => [t.toLowerCase(), t] as const),
        ).values(),
      ).slice(0, 10)
      const payload = {
        user: user.id,
        title: title.trim() || 'Sem título',
        content,
        itinerary_data: mindMap,
        tags: tagsLimpas,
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

  const handleTogglePin = async (note: StudentNote) => {
    setPinningId(note.id)
    try {
      await setNotePinned(note.id, !note.pinned)
      await loadNotes()
      toast({ title: note.pinned ? 'Nota desafixada.' : 'Nota fixada no topo.' })
    } catch {
      toast({ title: 'Erro ao fixar nota.', variant: 'destructive' })
    } finally {
      setPinningId(null)
    }
  }

  const addTag = () => {
    const t = tagDraft.trim().replace(/\s+/g, ' ').slice(0, 40)
    if (t && tags.length < 10 && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) {
      setTags([...tags, t])
    }
    setTagDraft('')
    setAddingTag(false)
  }

  const removeTag = (t: string) => setTags(tags.filter((x) => x !== t))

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

  // Busca do cabeçalho: filtra as listas no próprio front (título + conteúdo + etiquetas).
  const busca = query.trim().toLowerCase()
  const notaCasaBusca = (n: StudentNote) =>
    !busca ||
    (n.title || '').toLowerCase().includes(busca) ||
    stripHtml(n.content || '')
      .toLowerCase()
      .includes(busca) ||
    (n.tags || []).some((t) => t.toLowerCase().includes(busca))
  const casaFiltro = (n: StudentNote) => {
    if (filtro === 'fixadas') return !!n.pinned
    if (filtro === 'mapas') return ehMapa(n)
    if (filtro === 'texto') return !ehMapa(n)
    return true
  }
  // Fixadas primeiro, mantendo a ordem de atualização dentro de cada grupo.
  const filteredNotes = notes
    .filter((n) => notaCasaBusca(n) && casaFiltro(n))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const filteredShared = sharedNotes.filter(notaCasaBusca)

  // Tab interna da folha ('texto' | 'mapa') — controlada para que o atalho
  // "+ Novo mapa mental" abra a nova nota direto no modo Mapa mental.
  const [focusArea, setFocusArea] = useState('texto')

  useEffect(() => {
    if (selected) {
      setTitle(selected.title || '')
      setContent(selected.content || '')
      const raw = selected.itinerary_data as any
      setMindMap(raw && Array.isArray(raw?.nodes) ? (raw as MindMapData) : emptyMindMap)
      setTags(Array.isArray(selected.tags) ? selected.tags : [])
    } else {
      setTitle('')
      setContent('')
      setMindMap(emptyMindMap)
      setTags([])
    }
  }, [selectedId, notes])

  const handleNewNote = () => {
    setSelectedId(null)
    setTitle('')
    setContent('')
    setMindMap(emptyMindMap)
    setTags([])
  }

  // Atalho da lista: limpa o formulário e abre direto no modo Mapa mental
  // (salva em cima do mesmo fluxo: vira nota só quando o aluno salva).
  const handleNewMindMap = () => {
    handleNewNote()
    setFocusArea('mapa')
  }

  const handleSave = async () => {
    if (!user) return
    if (!title.trim() && !content.trim() && mindMap.nodes.length === 0) {
      toast({ title: 'Adicione um título ou conteúdo.', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      // Etiquetas: texto curto, sem duplicadas (comparação sem maiúsculas), máx. 10.
      const tagsLimpas = Array.from(
        new Map(
          tags
            .map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 40))
            .filter(Boolean)
            .map((t) => [t.toLowerCase(), t] as const),
        ).values(),
      ).slice(0, 10)
      const payload = {
        user: user.id,
        title: title.trim() || 'Sem título',
        content,
        itinerary_data: mindMap,
        tags: tagsLimpas,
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

  const handleTogglePin = async (note: StudentNote) => {
    setPinningId(note.id)
    try {
      await setNotePinned(note.id, !note.pinned)
      await loadNotes()
      toast({ title: note.pinned ? 'Nota desafixada.' : 'Nota fixada no topo.' })
    } catch {
      toast({ title: 'Erro ao fixar nota.', variant: 'destructive' })
    } finally {
      setPinningId(null)
    }
  }

  const addTag = () => {
    const t = tagDraft.trim().replace(/\s+/g, ' ').slice(0, 40)
    if (t && tags.length < 10 && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) {
      setTags([...tags, t])
    }
    setTagDraft('')
    setAddingTag(false)
  }

  const removeTag = (t: string) => setTags(tags.filter((x) => x !== t))

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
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

  // Busca do cabeçalho: filtra as listas no próprio front (título + conteúdo + etiquetas).
  const busca = query.trim().toLowerCase()
  const notaCasaBusca = (n: StudentNote) =>
    !busca ||
    (n.title || '').toLowerCase().includes(busca) ||
    stripHtml(n.content || '')
      .toLowerCase()
      .includes(busca) ||
    (n.tags || []).some((t) => t.toLowerCase().includes(busca))
  const casaFiltro = (n: StudentNote) => {
    if (filtro === 'fixadas') return !!n.pinned
    if (filtro === 'mapas') return ehMapa(n)
    if (filtro === 'texto') return !ehMapa(n)
    return true
  }
  // Fixadas primeiro, mantendo a ordem de atualização dentro de cada grupo.
  const filteredNotes = notes
    .filter((n) => notaCasaBusca(n) && casaFiltro(n))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const filteredShared = sharedNotes.filter(notaCasaBusca)

  // Tab interna da folha ('texto' | 'mapa') — controlada para que o atalho
  // "+ Novo mapa mental" abra a nova nota direto no modo Mapa mental.
  const [focusArea, setFocusArea] = useState('texto')

  useEffect(() => {
    if (selected) {
      setTitle(selected.title || '')
      setContent(selected.content || '')
      const raw = selected.itinerary_data as any
      setMindMap(raw && Array.isArray(raw?.nodes) ? (raw as MindMapData) : emptyMindMap)
      setTags(Array.isArray(selected.tags) ? selected.tags : [])
    } else {
      setTitle('')
      setContent('')
      setMindMap(emptyMindMap)
      setTags([])
    }
  }, [selectedId, notes])

  const handleNewNote = () => {
    setSelectedId(null)
    setTitle('')
    setContent('')
    setMindMap(emptyMindMap)
    setTags([])
  }

  // Atalho da lista: limpa o formulário e abre direto no modo Mapa mental
  // (salva em cima do mesmo fluxo: vira nota só quando o aluno salva).
  const handleNewMindMap = () => {
    handleNewNote()
    setFocusArea('mapa')
  }

  const handleSave = async () => {
    if (!user) return
    if (!title.trim() && !content.trim() && mindMap.nodes.length === 0) {
      toast({ title: 'Adicione um título ou conteúdo.', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      // Etiquetas: texto curto, sem duplicadas (comparação sem maiúsculas), máx. 10.
=======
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

  // Busca do cabeçalho: filtra as listas no próprio front (título + conteúdo + etiquetas).
  const busca = query.trim().toLowerCase()
  const notaCasaBusca = (n: StudentNote) =>
    !busca ||
    (n.title || '').toLowerCase().includes(busca) ||
    stripHtml(n.content || '')
      .toLowerCase()
      .includes(busca) ||
    (n.tags || []).some((t) => t.toLowerCase().includes(busca))
  const casaFiltro = (n: StudentNote) => {
    if (filtro === 'fixadas') return !!n.pinned
    if (filtro === 'mapas') return ehMapa(n)
    if (filtro === 'texto') return !ehMapa(n)
    return true
  }
  // Fixadas primeiro, mantendo a ordem de atualização dentro de cada grupo.
  const filteredNotes = notes
    .filter((n) => notaCasaBusca(n) && casaFiltro(n))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
  const filteredShared = sharedNotes.filter(notaCasaBusca)

  // Tab interna da folha ('texto' | 'mapa') — controlada para que o atalho
  // "+ Novo mapa mental" abra a nova nota direto no modo Mapa mental.
  const [focusArea, setFocusArea] = useState('texto')

  useEffect(() => {
    if (selected) {
      setTitle(selected.title || '')
      setContent(selected.content || '')
      const raw = selected.itinerary_data as any
      setMindMap(raw && Array.isArray(raw?.nodes) ? (raw as MindMapData) : emptyMindMap)
      setTags(Array.isArray(selected.tags) ? selected.tags : [])
    } else {
      setTitle('')
      setContent('')
      setMindMap(emptyMindMap)
      setTags([])
    }
  }, [selectedId, notes])

  const handleNewNote = () => {
    setSelectedId(null)
    setTitle('')
    setContent('')
    setMindMap(emptyMindMap)
    setTags([])
  }

  // Atalho da lista: limpa o formulário e abre direto no modo Mapa mental
  // (salva em cima do mesmo fluxo: vira nota só quando o aluno salva).
  const handleNewMindMap = () => {
    handleNewNote()
    setFocusArea('mapa')
  }

  const handleSave = async () => {
    if (!user) return
    if (!title.trim() && !content.trim() && mindMap.nodes.length === 0) {
      toast({ title: 'Adicione um título ou conteúdo.', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      // Etiquetas: texto curto, sem duplicadas (comparação sem maiúsculas), máx. 10.
      const tagsLimpas = Array.from(
        new Map(
          tags
            .map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 40))
            .filter(Boolean)
            .map((t) => [t.toLowerCase(), t] as const),
        ).values(),
      ).slice(0, 10)
      const payload = {
        user: user.id,
        title: title.trim() || 'Sem título',
        content,
        itinerary_data: mindMap,
        tags: tagsLimpas,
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

  const handleTogglePin = async (note: StudentNote) => {
    setPinningId(note.id)
    try {
      await setNotePinned(note.id, !note.pinned)
      await loadNotes()
      toast({ title: note.pinned ? 'Nota desafixada.' : 'Nota fixada no topo.' })
    } catch {
      toast({ title: 'Erro ao fixar nota.', variant: 'destructive' })
    } finally {
      setPinningId(null)
    }
  }

  const addTag = () => {
    const t = tagDraft.trim().replace(/\s+/g, ' ').slice(0, 40)
    if (t && tags.length < 10 && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) {
      setTags([...tags, t])
    }
    setTagDraft('')
    setAddingTag(false)
  }

  const removeTag = (t: string) => setTags(tags.filter((x) => x !== t))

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
                {/* Filtros em pílulas (PARTE 2A) */}
                <div
                  className="mb-3 flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Filtrar notas"
                >
                  {FILTROS.map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() => setFiltro(f.value)}
                      aria-pressed={filtro === f.value}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        filtro === f.value
                          ? 'border-[#1F3A2E] bg-[#1F3A2E] text-white'
                          : 'border-[#E6E0D2] bg-white text-[#7F7869] hover:bg-[#F6F3EC]',
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="max-h-[70dvh] space-y-3 overflow-y-auto pr-1">
                  {filteredNotes.length === 0 ? (
                    <div className="rounded-[14px] border border-[#E6E0D2] bg-white px-4 py-10 text-center">
                      <Notebook
                        aria-hidden="true"
                        className="mx-auto mb-2 h-6 w-6 text-[#B9B2A0]"
                      />
                      <p className="text-sm text-muted-foreground">
                        {notes.length === 0
                          ? 'Nenhuma nota ainda.'
                          : busca
                            ? 'Nada encontrado na busca.'
                            : 'Nenhuma nota neste filtro.'}
                      </p>
                    </div>
                  ) : (
                    filteredNotes.map((n) => {
                      const aberta = selectedId === n.id
                      const trecho = stripHtml(n.content || '')
                      const noteTags = (n.tags || []).filter(Boolean)
                      const visiveis = noteTags.slice(0, 2)
                      const rotulo = n.title || 'Sem título'
                      return (
                        <div
                          key={n.id}
                          className={cn(
                            'relative w-full rounded-[14px] border p-4 pr-11 transition-colors',
                            aberta
                              ? 'border-[#F1DDA6] bg-[#FFF6DC]'
                              : 'border-[#E6E0D2] bg-white hover:border-[#D8D0BC]',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedId(n.id)}
                            aria-current={aberta ? 'true' : undefined}
                            className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">
                                {rotulo}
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
                            {visiveis.length > 0 && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {visiveis.map((t) => (
                                  <span
                                    key={t}
                                    className="rounded-full bg-[#F1ECE0] px-2 py-0.5 text-[10px] font-medium text-[#7F7869]"
                                  >
                                    {t}
                                  </span>
                                ))}
                                {noteTags.length > visiveis.length && (
                                  <span className="rounded-full bg-[#F1ECE0] px-2 py-0.5 text-[10px] font-medium text-[#7F7869]">
                                    +{noteTags.length - visiveis.length}
                                  </span>
                                )}
                              </div>
                            )}
                            {n.is_public && (
                              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#E3F1E9] px-2 py-0.5 text-[10px] font-semibold text-[#1F6B4A]">
                                <Globe className="h-3 w-3" aria-hidden="true" /> Compartilhada
                              </span>
                            )}
                          </button>
                          {/* Alfinete: fixar/desafixar (PARTE 2A). Fora do botão
                              principal para não aninhar botões (HTML inválido). */}
                          <button
                            type="button"
                            onClick={() => handleTogglePin(n)}
                            disabled={pinningId === n.id}
                            title={n.pinned ? 'Desafixar nota' : 'Fixar nota'}
                            aria-label={
                              n.pinned ? `Desafixar nota ${rotulo}` : `Fixar nota ${rotulo}`
                            }
                            aria-pressed={!!n.pinned}
                            className={cn(
                              'absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              n.pinned
                                ? 'bg-[#FBBF2D]/25 text-[#A97F14]'
                                : 'text-[#B9B2A0] hover:bg-[#F6F3EC] hover:text-[#7F7869]',
                            )}
                          >
                            <Pin
                              className={cn('h-3.5 w-3.5', n.pinned && 'fill-current')}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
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
                <Tabs
                  value={focusArea}
                  onValueChange={setFocusArea}
                  className="flex h-full flex-col"
                >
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

                  {/* Etiquetas da nota (PARTE 2A): chips com × + botão "+ etiqueta" */}
                  <div className="px-5 pt-1 sm:px-10 md:px-12">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tags.map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center gap-1 rounded-full bg-[#F1ECE0] py-0.5 pl-2.5 pr-1 text-xs font-medium text-[#5C574B]"
                        >
                          {t}
                          <button
                            type="button"
                            onClick={() => removeTag(t)}
                            aria-label={`Remover etiqueta ${t}`}
                            className="flex h-4 w-4 items-center justify-center rounded-full text-[#7F7869] transition-colors hover:bg-[#E6E0D2] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                      {addingTag ? (
                        <Input
                          value={tagDraft}
                          onChange={(e) => setTagDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              addTag()
                            } else if (e.key === 'Escape') {
                              setTagDraft('')
                              setAddingTag(false)
                            }
                          }}
                          onBlur={addTag}
                          autoFocus
                          maxLength={40}
                          aria-label="Nova etiqueta"
                          placeholder="Nome da etiqueta"
                          className="h-7 w-36 rounded-full border-[#E6E0D2] bg-white text-xs"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAddingTag(true)}
                          disabled={tags.length >= 10}
                          className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#D8D0BC] px-2.5 py-0.5 text-xs font-medium text-[#7F7869] transition-colors hover:bg-[#F6F3EC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" /> etiqueta
                        </button>
                      )}
                    </div>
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
                          title="Lista numerada"
                          onClick={() => execFormat('insertOrderedList')}
                        >
                          <ListOrdered className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton
                          title="Lista de tarefas"
                          onClick={() => execFormat('insertHTML', TASK_ITEM_HTML)}
                        >
                          <ListChecks className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>
                        <FormatToolButton
                          title="Marca-texto"
                          onClick={() => execFormat('hiliteColor', '#FFF1B8')}
                        >
                          <Highlighter className="h-4 w-4" aria-hidden="true" />
                        </FormatToolButton>                        <FormatToolButton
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
                        onChange={(html) => {
                          setContent(html)
                          notifyChange()
                        }}
                        variant="plain"
                        hideToolbar
                        editorRef={(el) => {
                          if (el) {
                            el.dataset.noteEditor = 'true'
                            el.addEventListener('change', onEditorChange)
                          }
                        }}
                      />
                    </div>
                  </TabsContent>
                  <TabsContent value="mapa" className="m-0 flex-1 px-5 pb-8 sm:px-10 md:px-12">
                    <MindMapEditor
                      data={mindMap}
                      onChange={(next) => {
                        setMindMap(next)
                        notifyChange()
                      }}
                    />
                  </TabsContent>
                </Tabs>
              </section>

              {/* DIREITA — Notícias de SST */}
              <aside className="min-w-0">
                <NewsPanel />
                {/* Card "Dica" (PARTE 2B) — amarelo claro #FFF6DC */}
                <div className="mt-4 rounded-[14px] border border-[#F1DDA6] bg-[#FFF6DC] p-4">
                  <h3 className="mb-1 font-serif text-sm font-bold text-[#A97F14]">Dica</h3>
                  <p className="text-xs leading-relaxed text-[#7F7869]">
                    Use etiquetas para agrupar suas anotações por NR ou curso e fixe as notas que
                    você consulta sempre.
                  </p>
                </div>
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
