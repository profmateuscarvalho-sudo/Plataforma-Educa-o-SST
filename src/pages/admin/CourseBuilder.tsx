import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/accordion'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  Plus,
  Trash2,
  ChevronLeft,
  FileText,
  PlayCircle,
  Eye,
  Edit,
  Pencil,
  ListChecks,
  CheckSquare,
  GraduationCap,
} from 'lucide-react'
import { getCourse, updateCourse } from '@/services/courses'
import { getInstructors } from '@/services/instructors'
import {
  getCourseModules,
  getCourseLessons,
  getCourseMaterials,
  getCourseQuizzes,
  createModule,
  updateModule,
  deleteModule,
  createLesson,
  updateLesson,
  deleteLesson,
  createMaterial,
  updateMaterial,
  deleteMaterial,
  createQuiz,
  updateQuiz,
  deleteQuiz,
} from '@/services/curriculum'
import { Course, Instructor, Module, Lesson, Material, Quiz } from '@/types'
import { toast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import pb from '@/lib/pocketbase/client'
import { QuizQuestionsModal } from '@/components/admin/QuizQuestionsModal'
import { InstructorMultiSelect } from '@/components/admin/InstructorMultiSelect'
import { UserRound } from 'lucide-react'

type DialogState =
  | { type: 'module' }
  | { type: 'edit_module'; module: Module }
  | { type: 'lesson' | 'material' | 'quiz'; moduleId: string }
  | { type: 'edit_lesson'; lesson: Lesson }
  | { type: 'edit_material'; material: Material }
  | { type: 'edit_quiz'; quiz: Quiz }
  | null

export default function CourseBuilder() {
  const { id } = useParams()
  const [course, setCourse] = useState<Course | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [dialog, setDialog] = useState<DialogState>(null)
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null)
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [comingSoon, setComingSoon] = useState(false)

  const loadData = async () => {
    if (!id) return
    const [c, m, l, mat, q, ins] = await Promise.all([
      getCourse(id),
      getCourseModules(id),
      getCourseLessons(id),
      getCourseMaterials(id),
      getCourseQuizzes(id),
      getInstructors().catch(() => [] as Instructor[]),
    ])
    setCourse(c)
    setModules(m)
    setLessons(l)
    setMaterials(mat)
    setQuizzes(q)
    setInstructors(ins)
  }

  // Ao chegar o curso, sincroniza os campos editáveis (professores / Em breve).
  useEffect(() => {
    setSelectedIds(course?.instructors || [])
    setComingSoon(course?.coming_soon || false)
  }, [course?.id, course?.instructors, course?.coming_soon])

  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const handleSubmitDetails = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!id) return
    const fd = new FormData(e.currentTarget)
    fd.delete('instructors')
    selectedIds.forEach((sel) => fd.append('instructors', sel))
    fd.set('coming_soon', String(comingSoon))
    try {
      await updateCourse(id, fd)
      toast({ title: 'Detalhes do curso salvos' })
      loadData()
    } catch (err) {
      toast({
        title: 'Erro ao salvar detalhes',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  const submitModule = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    try {
      await createModule({
        course: id,
        title: fd.get('title') as string,
        description: (fd.get('description') as string) || '',
        topics: (fd.get('topics') as string) || '',
      })
      toast({ title: 'Módulo criado' })
      setDialog(null)
      loadData()
    } catch {
      toast({ title: 'Erro', variant: 'destructive' })
    }
  }

  const submitEditModule = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.type !== 'edit_module') return
    const fd = new FormData(e.currentTarget)
    try {
      await updateModule(dialog.module.id, {
        title: fd.get('title') as string,
        order: Number(fd.get('order') || 0),
        description: (fd.get('description') as string) || '',
        topics: (fd.get('topics') as string) || '',
      })
      toast({ title: 'Salvo' })
      setDialog(null)
      loadData()
    } catch {
      toast({ title: 'Erro', variant: 'destructive' })
    }
  }

  const submitEditLesson = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.type !== 'edit_lesson') return
    const fd = new FormData(e.currentTarget)
    try {
      await updateLesson(dialog.lesson.id, {
        title: fd.get('title') as string,
        description: (fd.get('description') as string) || '',
        panda_video_id: fd.get('panda_video_id') as string,
        order: Number(fd.get('order') || 0),
      })
      toast({ title: 'Salvo' })
      setDialog(null)
      loadData()
    } catch (err) {
      toast({
        title: 'Erro ao salvar aula',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  const submitEditMaterial = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.type !== 'edit_material') return
    const fd = new FormData(e.currentTarget)
    const file = fd.get('file') as File | null
    try {
      // Sem novo arquivo, mantém o atual: envia apenas o título.
      if (file && file.size > 0) {
        await updateMaterial(dialog.material.id, fd)
      } else {
        const data = new FormData()
        data.append('title', (fd.get('title') as string) || '')
        await updateMaterial(dialog.material.id, data)
      }
      toast({ title: 'Salvo' })
      setDialog(null)
      loadData()
    } catch (err) {
      toast({
        title: 'Erro ao salvar material',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  const submitEditQuiz = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.type !== 'edit_quiz') return
    const fd = new FormData(e.currentTarget)
    try {
      await updateQuiz(dialog.quiz.id, {
        title: fd.get('title') as string,
      })
      toast({ title: 'Salvo' })
      setDialog(null)
      loadData()
    } catch (err) {
      toast({
        title: 'Erro ao salvar quiz',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  const submitLesson = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.type !== 'lesson') return
    const fd = new FormData(e.currentTarget)
    try {
      await createLesson({
        module: dialog.moduleId,
        title: fd.get('title') as string,
        description: fd.get('description') as string,
        panda_video_id: fd.get('panda_video_id') as string,
      })
      toast({ title: 'Aula adicionada' })
      setDialog(null)
      loadData()
    } catch {
      toast({ title: 'Erro', variant: 'destructive' })
    }
  }

  const submitMaterial = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.type !== 'material') return
    const fd = new FormData(e.currentTarget)
    fd.append('module', dialog.moduleId)
    try {
      await createMaterial(fd)
      toast({ title: 'Material enviado' })
      setDialog(null)
      loadData()
    } catch {
      toast({ title: 'Erro', variant: 'destructive' })
    }
  }

  const submitQuiz = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (dialog?.type !== 'quiz') return
    const fd = new FormData(e.currentTarget)
    try {
      await createQuiz({
        module: dialog.moduleId,
        title: fd.get('title') as string,
      })
      toast({ title: 'Quiz adicionado' })
      setDialog(null)
      loadData()
    } catch {
      toast({ title: 'Erro', variant: 'destructive' })
    }
  }

  const remove = async (type: 'module' | 'lesson' | 'material' | 'quiz', delId: string) => {
    if (!confirm('Excluir item?')) return
    const fn =
      type === 'module'
        ? deleteModule
        : type === 'lesson'
          ? deleteLesson
          : type === 'material'
            ? deleteMaterial
            : deleteQuiz
    await fn(delId)
    loadData()
  }

  if (!course) return <div>Carregando...</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 border-b pb-4 flex-wrap">
        <Button variant="ghost" size="icon" asChild>
          <Link to="/admin/cursos">
            <ChevronLeft />
          </Link>
        </Button>
        <div>
          <h2 className="text-2xl font-serif font-bold text-secondary">Construtor de Currículo</h2>
          <p className="text-slate-500 text-sm">Curso: {course.title}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" asChild>
            <Link to={`/plataforma/curso/${course.id}/aula`} target="_blank">
              <Eye className="w-4 h-4 mr-2" /> Visualizar como Aluno
            </Link>
          </Button>
          <Button className="bg-primary" onClick={() => setDialog({ type: 'module' })}>
            <Plus className="w-4 h-4 mr-2" /> Novo Módulo
          </Button>
        </div>
      </div>

      <form onSubmit={handleSubmitDetails} className="rounded-lg border bg-white p-4 space-y-4">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-primary" />
          <h3 className="font-serif font-bold text-secondary">Detalhes do Curso</h3>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Professor(es)</Label>
            <InstructorMultiSelect
              instructors={instructors}
              value={selectedIds}
              onChange={setSelectedIds}
            />
          </div>
          <div className="space-y-4">
            <div className="flex items-center gap-2 pt-1">
              <Switch
                id="course_coming_soon"
                checked={comingSoon}
                onCheckedChange={setComingSoon}
              />
              <Label htmlFor="course_coming_soon">Em breve</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="course_launch_label">Previsão de lançamento</Label>
              <Input
                id="course_launch_label"
                name="launch_label"
                defaultValue={course.launch_label}
                placeholder="Ex.: Março de 2027"
                maxLength={40}
              />
            </div>
          </div>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="details_subtitle">Subtítulo</Label>
            <Input
              id="details_subtitle"
              name="subtitle"
              defaultValue={course.subtitle}
              placeholder="Ex.: Com Aljan Machado, da Arkhe Consultoria"
              maxLength={160}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="details_intro">Apresentação</Label>
            <Textarea
              id="details_intro"
              name="intro"
              rows={3}
              defaultValue={course.intro}
              placeholder="Texto de apresentação do curso exibido na página de venda"
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="details_outcomes">Ao final, o aluno terá referências para</Label>
            <Textarea
              id="details_outcomes"
              name="outcomes"
              rows={4}
              defaultValue={course.outcomes}
              placeholder="Um item por linha"
            />
            <p className="text-xs text-muted-foreground">um item por linha</p>
          </div>
          <div className="grid grid-cols-2 gap-4 md:col-span-2">
            <div className="space-y-2">
              <Label htmlFor="details_workload">Carga horária</Label>
              <Input
                id="details_workload"
                name="workload"
                defaultValue={course.workload}
                placeholder="Ex.: 6 horas"
                maxLength={80}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="details_level">Nível</Label>
              <Input
                id="details_level"
                name="level"
                defaultValue={course.level}
                placeholder="Ex.: Iniciante"
                maxLength={80}
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">Salvar Detalhes</Button>
          {comingSoon && (
            <span className="inline-flex items-center gap-1 rounded-full bg-yellow-100 text-yellow-800 border border-yellow-300 px-2.5 py-0.5 text-xs font-medium">
              Este curso está marcado como "Em breve" — ficará bloqueado para os alunos até ser
              liberado
            </span>
          )}
        </div>
      </form>

      <Accordion type="multiple" className="space-y-4">
        {modules
          .sort((a, b) => a.order - b.order)
          .map((mod) => (
            <AccordionItem
              value={mod.id}
              key={mod.id}
              className="border rounded-lg bg-white overflow-hidden"
            >
              <AccordionTrigger className="px-4 hover:no-underline hover:bg-slate-50 font-bold text-secondary">
                <span className="flex-1 text-left">{mod.title}</span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4 pt-2 bg-slate-50 border-t space-y-6">
                <div>
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="font-semibold text-slate-700">Aulas</h4>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDialog({ type: 'lesson', moduleId: mod.id })}
                    >
                      <Plus className="w-3 h-3 mr-1" /> Adicionar
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {lessons
                      .filter((l) => l.module === mod.id)
                      .map((l) => (
                        <div
                          key={l.id}
                          className="flex justify-between items-center bg-white p-3 rounded border"
                        >
                          <div className="flex items-center gap-3">
                            <PlayCircle className="w-4 h-4 text-primary" />
                            <span className="font-medium text-sm">{l.title}</span>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-500"
                              title="Editar aula"
                              aria-label={`Editar aula ${l.title}`}
                              onClick={() => setDialog({ type: 'edit_lesson', lesson: l })}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-500"
                              title="Excluir aula"
                              aria-label={`Excluir aula ${l.title}`}
                              onClick={() => remove('lesson', l.id)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    {!lessons.filter((l) => l.module === mod.id).length && (
                      <p className="text-xs text-slate-400">Nenhuma aula.</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="font-semibold text-slate-700">Quizzes</h4>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDialog({ type: 'quiz', moduleId: mod.id })}
                    >
                      <Plus className="w-3 h-3 mr-1" /> Adicionar
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {quizzes
                      .filter((q) => q.module === mod.id)
                      .map((q) => (
                        <div
                          key={q.id}
                          className="flex justify-between items-center bg-white p-3 rounded border"
                        >
                          <div className="flex items-center gap-3">
                            <CheckSquare className="w-4 h-4 text-emerald-600" />
                            <span className="font-medium text-sm">{q.title}</span>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-500"
                              onClick={() => setSelectedQuiz(q)}
                              title="Gerenciar Perguntas"
                              aria-label={`Gerenciar perguntas do quiz ${q.title}`}
                            >
                              <ListChecks className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-500"
                              title="Editar quiz"
                              aria-label={`Editar quiz ${q.title}`}
                              onClick={() => setDialog({ type: 'edit_quiz', quiz: q })}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-500"
                              onClick={() => remove('quiz', q.id)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    {!quizzes.filter((q) => q.module === mod.id).length && (
                      <p className="text-xs text-slate-400">Nenhum quiz.</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="font-semibold text-slate-700">Materiais de Apoio</h4>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDialog({ type: 'material', moduleId: mod.id })}
                    >
                      <Plus className="w-3 h-3 mr-1" /> Adicionar
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {materials
                      .filter((m) => m.module === mod.id)
                      .map((m) => (
                        <div
                          key={m.id}
                          className="flex justify-between items-center bg-white p-3 rounded border"
                        >
                          <div className="flex items-center gap-3">
                            <FileText className="w-4 h-4 text-accent" />
                            <span className="font-medium text-sm">{m.title}</span>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-slate-500"
                              title="Editar material"
                              aria-label={`Editar material ${m.title}`}
                              onClick={() => setDialog({ type: 'edit_material', material: m })}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-500"
                              title="Excluir material"
                              aria-label={`Excluir material ${m.title}`}
                              onClick={() => remove('material', m.id)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    {!materials.filter((m) => m.module === mod.id).length && (
                      <p className="text-xs text-slate-400">Nenhum material.</p>
                    )}
                  </div>
                </div>
                <div className="pt-4 border-t flex items-center justify-between">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-slate-600"
                    onClick={() => setDialog({ type: 'edit_module', module: mod })}
                  >
                    <Edit className="w-4 h-4 mr-2" /> Editar Módulo
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => remove('module', mod.id)}>
                    Excluir Módulo
                  </Button>
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
      </Accordion>

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          {dialog?.type === 'module' && (
            <form onSubmit={submitModule} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Criar Novo Módulo</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label>Título</Label>
                <Input name="title" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="module-description">Descrição</Label>
                <Textarea
                  id="module-description"
                  name="description"
                  rows={2}
                  placeholder="Descrição curta do módulo"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="module-topics">Tópicos do módulo</Label>
                <Textarea
                  id="module-topics"
                  name="topics"
                  rows={4}
                  placeholder={'Um tópico por linha\nEx.: NR-35 na prática'}
                />
                <p className="text-xs text-muted-foreground">um tópico por linha</p>
              </div>
              <Button type="submit" className="w-full">
                Salvar
              </Button>
            </form>
          )}
          {dialog?.type === 'edit_module' && (
            <form
              onSubmit={submitEditModule}
              className="space-y-4"
              key={`edit_mod_${dialog.module.id}`}
            >
              <DialogHeader>
                <DialogTitle>Editar Módulo</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label>Título</Label>
                <Input name="title" defaultValue={dialog.module.title} required />
              </div>
              <div className="space-y-2">
                <Label>Ordem de Exibição (Opcional)</Label>
                <Input name="order" type="number" defaultValue={dialog.module.order || 0} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-module-description">Descrição</Label>
                <Textarea
                  id="edit-module-description"
                  name="description"
                  rows={2}
                  defaultValue={dialog.module.description}
                  placeholder="Descrição curta do módulo"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-module-topics">Tópicos do módulo</Label>
                <Textarea
                  id="edit-module-topics"
                  name="topics"
                  rows={4}
                  defaultValue={dialog.module.topics}
                  placeholder={'Um tópico por linha\nEx.: NR-35 na prática'}
                />
                <p className="text-xs text-muted-foreground">um tópico por linha</p>
              </div>
              <Button type="submit" className="w-full">
                Salvar Alterações
              </Button>
            </form>
          )}
          {dialog?.type === 'lesson' && (
            <form onSubmit={submitLesson} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Adicionar Aula</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label>Título</Label>
                <Input name="title" required />
              </div>
              <div className="space-y-2">
                <Label>ID do Vídeo (Panda Video)</Label>
                <Input name="panda_video_id" required />
              </div>
              <div className="space-y-2">
                <Label>Descrição</Label>
                <textarea
                  name="description"
                  className="w-full border rounded p-2 text-sm"
                  rows={3}
                />
              </div>
              <Button type="submit" className="w-full">
                Salvar
              </Button>
            </form>
          )}
          {dialog?.type === 'material' && (
            <form onSubmit={submitMaterial} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Enviar Material</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label>Título do Material</Label>
                <Input name="title" required />
              </div>
              <div className="space-y-2">
                <Label>Arquivo</Label>
                <Input name="file" type="file" required />
              </div>
              <Button type="submit" className="w-full">
                Enviar
              </Button>
            </form>
          )}
          {dialog?.type === 'quiz' && (
            <form onSubmit={submitQuiz} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Adicionar Quiz</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label>Título do Quiz</Label>
                <Input name="title" required placeholder="Ex: Avaliação do Módulo 1" />
              </div>
              <Button type="submit" className="w-full">
                Criar Quiz
              </Button>
            </form>
          )}
          {dialog?.type === 'edit_lesson' && (
            <form
              onSubmit={submitEditLesson}
              className="space-y-4"
              key={`edit_lesson_${dialog.lesson.id}`}
            >
              <DialogHeader>
                <DialogTitle>Editar Aula</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="edit-lesson-title">Título</Label>
                <Input
                  id="edit-lesson-title"
                  name="title"
                  defaultValue={dialog.lesson.title}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-lesson-panda">ID do Vídeo (Panda Video)</Label>
                <Input
                  id="edit-lesson-panda"
                  name="panda_video_id"
                  defaultValue={dialog.lesson.panda_video_id}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-lesson-description">Descrição</Label>
                <Textarea
                  id="edit-lesson-description"
                  name="description"
                  rows={3}
                  defaultValue={dialog.lesson.description}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-lesson-order">Ordem de Exibição (Opcional)</Label>
                <Input
                  id="edit-lesson-order"
                  name="order"
                  type="number"
                  defaultValue={dialog.lesson.order || 0}
                />
              </div>
              <Button type="submit" className="w-full">
                Salvar Alterações
              </Button>
            </form>
          )}
          {dialog?.type === 'edit_material' && (
            <form
              onSubmit={submitEditMaterial}
              className="space-y-4"
              key={`edit_material_${dialog.material.id}`}
            >
              <DialogHeader>
                <DialogTitle>Editar Material</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="edit-material-title">Título do Material</Label>
                <Input
                  id="edit-material-title"
                  name="title"
                  defaultValue={dialog.material.title}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-material-file">Trocar arquivo (opcional)</Label>
                <Input id="edit-material-file" name="file" type="file" />
                <p className="text-xs text-muted-foreground">Sem novo arquivo, o atual é mantido</p>
              </div>
              <Button type="submit" className="w-full">
                Salvar Alterações
              </Button>
            </form>
          )}
          {dialog?.type === 'edit_quiz' && (
            <form
              onSubmit={submitEditQuiz}
              className="space-y-4"
              key={`edit_quiz_${dialog.quiz.id}`}
            >
              <DialogHeader>
                <DialogTitle>Editar Quiz</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="edit-quiz-title">Título do Quiz</Label>
                <Input
                  id="edit-quiz-title"
                  name="title"
                  defaultValue={dialog.quiz.title}
                  required
                  placeholder="Ex: Avaliação do Módulo 1"
                />
              </div>
              <Button type="submit" className="w-full">
                Salvar Alterações
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <QuizQuestionsModal quiz={selectedQuiz} onClose={() => setSelectedQuiz(null)} />

      {/* referências usadas no detalhe do curso */}
      <span className="hidden">
        <UserRound />
        <img
          src={course.thumbnail ? pb.files.getUrl(course, course.thumbnail) : undefined}
          alt=""
        />
      </span>
    </div>
  )
}
