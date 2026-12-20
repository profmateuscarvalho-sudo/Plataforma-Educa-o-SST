import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Plus, Trash2, Edit, BookOpen, UserRound } from 'lucide-react'
import { getCourses, deleteCourse } from '@/services/courses'
import { getInstructors } from '@/services/instructors'
import { Course, Instructor } from '@/types'
import { toast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import pb from '@/lib/pocketbase/client'
import { useRealtime } from '@/hooks/use-realtime'
import { InstructorManager } from '@/components/admin/InstructorManager'
import { CourseFormDialog } from '@/components/admin/CourseFormDialog'

export default function AdminCourses() {
  const [courses, setCourses] = useState<Course[]>([])
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Course | null>(null)

  const load = () =>
    Promise.all([getCourses(), getInstructors()])
      .then(([cs, ins]) => {
        setCourses(cs)
        setInstructors(ins)
      })
      .catch(console.error)

  useEffect(() => {
    load()
  }, [])

  useRealtime('courses', () => {
    load()
  })
  useRealtime('instructors', () => {
    load()
  })

  const handleOpen = (c?: Course) => {
    setEditing(c || null)
    setOpen(true)
  }

  const handleSaved = () => {
    setOpen(false)
    load()
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir este curso?')) return
    try {
      await deleteCourse(id)
      toast({ title: 'Curso excluído com sucesso' })
      load()
    } catch (err) {
      toast({ title: 'Erro ao excluir', description: getErrorMessage(err), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-8">
      <Tabs defaultValue="courses" className="w-full">
        <TabsList className="grid w-full grid-cols-2 max-w-xs">
          <TabsTrigger value="courses">Cursos</TabsTrigger>
          <TabsTrigger value="instructors">Professores</TabsTrigger>
        </TabsList>

        <TabsContent value="courses" className="space-y-8">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-3xl font-serif font-bold text-secondary">Cursos</h2>
              <p className="text-muted-foreground mt-1">Gerencie os cursos e currículos.</p>
            </div>
            <Button onClick={() => handleOpen()}>
              <Plus className="mr-2 w-4 h-4" /> Novo Curso
            </Button>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Curso</TableHead>
                    <TableHead>Professores</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Preço</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {courses.map((course) => (
                    <TableRow key={course.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-3">
                          {course.thumbnail ? (
                            <img
                              src={pb.files.getUrl(course, course.thumbnail)}
                              alt="Thumbnail"
                              className="w-10 h-10 rounded object-cover"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded bg-slate-100 flex items-center justify-center">
                              <BookOpen className="w-4 h-4 text-slate-400" />
                            </div>
                          )}
                          <div>
                            <div>{course.title}</div>
                            {course.coming_soon && (
                              <Badge className="mt-1 bg-yellow-100 text-yellow-800 border border-yellow-300 hover:bg-yellow-100">
                                Em breve{course.launch_label ? ` — ${course.launch_label}` : ''}
                              </Badge>
                            )}
                            {!course.coming_soon && course.launch_label && (
                              <div className="text-xs text-muted-foreground mt-0.5">
                                {course.launch_label}
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          {(course.expand?.instructors || []).map((i) => (
                            <div key={i.id} className="flex items-center gap-1.5" title={i.name}>
                              {i.photo ? (
                                <img
                                  src={pb.files.getUrl(i, i.photo, { thumb: '100x100' })}
                                  alt={i.name}
                                  className="w-6 h-6 rounded-full object-cover"
                                />
                              ) : (
                                <span className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center">
                                  <UserRound className="w-3.5 h-3.5 text-slate-400" />
                                </span>
                              )}
                              <span className="text-sm">{i.name}</span>
                            </div>
                          ))}
                          {!(course.expand?.instructors || []).length && (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{course.category}</TableCell>
                      <TableCell>
                        {course.is_free
                          ? 'Gratuito'
                          : new Intl.NumberFormat('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                            }).format(course.price)}
                      </TableCell>
                      <TableCell className="text-right space-x-2">
                        <Button variant="outline" size="sm" asChild>
                          <Link to={`/admin/cursos/${course.id}`}>Currículo</Link>
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleOpen(course)}>
                          <Edit className="w-4 h-4" aria-label={`Editar ${course.title}`} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-red-600"
                          onClick={() => handleDelete(course.id)}
                        >
                          <Trash2 className="w-4 h-4" aria-label={`Excluir ${course.title}`} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {courses.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                        Nenhum curso cadastrado.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="instructors">
          <InstructorManager />
        </TabsContent>
      </Tabs>

      <CourseFormDialog
        open={open}
        onOpenChange={setOpen}
        course={editing}
        instructors={instructors}
        onSaved={handleSaved}
      />
    </div>
  )
}
