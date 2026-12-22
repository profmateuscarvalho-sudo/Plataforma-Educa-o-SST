import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { createCourse, updateCourse } from '@/services/courses'
import { getInstructors } from '@/services/instructors'
import { Course, Instructor } from '@/types'
import { toast } from '@/hooks/use-toast'
import { extractFieldErrors, type FieldErrors, getErrorMessage } from '@/lib/pocketbase/errors'
import { InstructorMultiSelect } from '@/components/admin/InstructorMultiSelect'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Curso em edição; null/undefined = criar novo. */
  course?: Course | null
  /** Lista de professores já carregada pela página (opcional — busca se ausente). */
  instructors?: Instructor[]
  /** Chamado após salvar com sucesso (recarregar lista, etc.). */
  onSaved?: (course: Course) => void
}

const CATEGORIES = ['Medicina do Trabalho', 'Segurança do Trabalho', 'Gestão de SST']

/** PASSO 1B: formulário de curso (criar/editar) com professores, "Em breve" e previsão. */
export function CourseFormDialog({
  open,
  onOpenChange,
  course: editing,
  instructors: instructorsProp,
  onSaved,
}: Props) {
  const [isFree, setIsFree] = useState(false)
  const [comingSoon, setComingSoon] = useState(false)
  const [instructorIds, setInstructorIds] = useState<string[]>([])
  const [instructors, setInstructors] = useState<Instructor[]>(instructorsProp || [])
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (instructorsProp?.length) {
      setInstructors(instructorsProp)
    } else {
      getInstructors().then(setInstructors).catch(console.error)
    }
    setIsFree(editing?.is_free || false)
    setComingSoon(editing?.coming_soon || false)
    setInstructorIds(editing?.instructors || [])
    setFieldErrors({})
  }, [open, editing, instructorsProp])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setFieldErrors({})
    const fd = new FormData(e.currentTarget)
    fd.set('is_free', String(isFree))
    fd.set('coming_soon', String(comingSoon))
    // Relação múltipla PocketBase: um valor por id; vazio limpa a relação.
    fd.delete('instructors')
    instructorIds.forEach((sel) => fd.append('instructors', sel))
    const thumb = fd.get('thumbnail') as File
    if (!thumb?.size) fd.delete('thumbnail')

    setSaving(true)
    try {
      const saved = editing ? await updateCourse(editing.id, fd) : await createCourse(fd)
      toast({ title: editing ? 'Curso atualizado com sucesso' : 'Curso criado com sucesso' })
      onOpenChange(false)
      onSaved?.(saved)
    } catch (err) {
      setFieldErrors(extractFieldErrors(err))
      toast({ title: 'Erro ao salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar Curso' : 'Novo Curso'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="course-title">Título *</Label>
            <Input
              id="course-title"
              name="title"
              defaultValue={editing?.title}
              required
              autoComplete="off"
            />
            {fieldErrors.title && <p className="text-xs text-red-500 mt-1">{fieldErrors.title}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="course-category">Categoria</Label>
            <Select name="category" defaultValue={editing?.category || CATEGORIES[0]}>
              <SelectTrigger id="course-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="course-description">Descrição</Label>
            <Input
              id="course-description"
              name="description"
              defaultValue={editing?.description}
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="course-subtitle">Subtítulo</Label>
            <Input
              id="course-subtitle"
              name="subtitle"
              defaultValue={editing?.subtitle}
              placeholder="Ex.: Com Aljan Machado, da Arkhe Consultoria"
              maxLength={160}
              autoComplete="off"
            />
            {fieldErrors.subtitle && (
              <p className="text-xs text-red-500 mt-1">{fieldErrors.subtitle}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="course-intro">Apresentação</Label>
            <Textarea
              id="course-intro"
              name="intro"
              defaultValue={editing?.intro}
              placeholder="Texto de apresentação do curso exibido na página de venda"
              rows={4}
            />
            {fieldErrors.intro && <p className="text-xs text-red-500 mt-1">{fieldErrors.intro}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="course-outcomes">Ao final, o aluno terá referências para</Label>
            <Textarea
              id="course-outcomes"
              name="outcomes"
              defaultValue={editing?.outcomes}
              placeholder="Um item por linha"
              rows={4}
            />
            <p className="text-xs text-muted-foreground">um item por linha</p>
            {fieldErrors.outcomes && (
              <p className="text-xs text-red-500 mt-1">{fieldErrors.outcomes}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="course-workload">Carga horária</Label>
              <Input
                id="course-workload"
                name="workload"
                defaultValue={editing?.workload}
                placeholder="Ex.: 6 horas"
                maxLength={80}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="course-level">Nível</Label>
              <Input
                id="course-level"
                name="level"
                defaultValue={editing?.level}
                placeholder="Ex.: Iniciante"
                maxLength={80}
                autoComplete="off"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Professor(es)</Label>
            <InstructorMultiSelect
              instructors={instructors}
              value={instructorIds}
              onChange={setInstructorIds}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="course-price">Preço (R$)</Label>
              <Input
                id="course-price"
                name="price"
                type="number"
                step="0.01"
                defaultValue={editing?.price}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="course-panda">Vídeo Promocional (Panda ID)</Label>
              <Input
                id="course-panda"
                name="panda_video_id"
                defaultValue={editing?.panda_video_id}
                autoComplete="off"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="course-thumbnail">Thumbnail (Capa)</Label>
            <Input id="course-thumbnail" type="file" name="thumbnail" accept="image/*" />
          </div>
          <div className="flex items-center gap-2 pt-2">
            <Switch id="is_free" checked={isFree} onCheckedChange={setIsFree} />
            <Label htmlFor="is_free">Acesso Gratuito</Label>
          </div>
          <div className="rounded-lg border bg-slate-50/60 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Switch id="coming_soon" checked={comingSoon} onCheckedChange={setComingSoon} />
              <Label htmlFor="coming_soon">Em breve</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="launch_label">Previsão de lançamento</Label>
              <Input
                id="launch_label"
                name="launch_label"
                defaultValue={editing?.launch_label}
                placeholder="Ex.: Março de 2027"
                maxLength={40}
                autoComplete="off"
              />
              {fieldErrors.launch_label && (
                <p className="text-xs text-red-500 mt-1">{fieldErrors.launch_label}</p>
              )}
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? 'Salvando...' : editing ? 'Salvar Alterações' : 'Criar Curso'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
