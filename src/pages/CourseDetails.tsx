import { useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, PlayCircle, Award, Share2 } from 'lucide-react'
import { CheckoutModal } from '@/components/CheckoutModal'
import { LeadForm } from '@/components/LeadForm'
import { getCourse } from '@/services/courses'
import { Course } from '@/types'
import pb from '@/lib/pocketbase/client'
import { setMetaTags } from '@/lib/utils'
import { PUBLIC_URL, getSharePreviewUrl } from '@/lib/constants'
import { PageHeader } from '@/components/PageHeader'
import { useToast } from '@/hooks/use-toast'
import { LockedBadge, LockedCta } from '@/components/LockedBadge'
import { useStudentAccess } from '@/hooks/use-student-access'
import { EmBreveBadge, InstructorAboutBlocks } from '@/components/course/CourseInstructors'

export default function CourseDetails() {
  const { id } = useParams()
  const [course, setCourse] = useState<Course | null>(null)
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
  const { toast } = useToast()
  // Detalhe permanece público; acesso (aulas) depende do plano. Prata/Ouro, compra
  // avulsa ou curso is_free liberam; caso contrário, CTA leva a /planos.
  const { canAccessCourse, loading: accessLoading } = useStudentAccess()
  const emBreve = course?.coming_soon === true
  const courseLocked = !!course && !accessLoading && !canAccessCourse(course)

  useEffect(() => {
    if (id) getCourse(id).then(setCourse).catch(console.error)
  }, [id])

  const shareUrl = getSharePreviewUrl('cursos', id || '')

  useEffect(() => {
    if (course) {
      const imgUrl = course.thumbnail
        ? `${PUBLIC_URL}/api/files/${course.collectionId}/${course.id}/${course.thumbnail}`
        : 'https://img.usecurling.com/p/1200/630?q=education%20course&color=green'
      setMetaTags({
        title: `${course.title} | Educação SST`,
        description: course.description || 'Curso de Segurança e Saúde no Trabalho.',
        image: imgUrl,
        url: `${PUBLIC_URL}/cursos/${id}`,
      })
    }
  }, [course, id])

  if (!course) return <div className="p-20 text-center text-2xl">Carregando...</div>

  const imgUrl = course.thumbnail
    ? pb.files.getUrl(course, course.thumbnail)
    : 'https://img.usecurling.com/p/800/400?q=education&color=green'

  return (
    <div className="min-h-screen bg-background pb-24">
      <PageHeader
        badge={course.category || 'Curso'}
        title={course.title}
        description={course.description}
      >
        <div className="flex flex-wrap gap-6 text-sm font-medium text-foreground">
          {emBreve && <EmBreveBadge />}
          {!emBreve && (
            <div className="flex items-center gap-2">
              <Award className="text-primary w-5 h-5" /> Certificado de Conclusão
            </div>
          )}
        </div>
      </PageHeader>

      {emBreve && course.launch_label && (
        <div className="container px-4 mt-6">
          <p className="inline-flex items-center rounded-full border border-[#F1DDA6] bg-[#FFF6DC] px-4 py-2 text-sm font-semibold text-[#8A6D1F]">
            Lançamento: {course.launch_label}
          </p>
        </div>
      )}

      <div className="container px-4 mt-12">
        <div className="flex flex-col lg:flex-row gap-12 items-start">
          <div className="flex-1 space-y-12">
            <section className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100">
              <h2 className="text-2xl font-serif font-bold text-secondary mb-6">
                Conteúdo Programático
              </h2>
              {/* PASSO 1C: professores do curso (foto 72px, temas em chips, bio HTML). */}
              <InstructorAboutBlocks course={course} />
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                      1
                    </div>
                    <span className="font-medium text-slate-800">
                      Acesso completo às aulas em vídeo
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-500">
                    <PlayCircle className="w-4 h-4" /> Plataforma Panda
                  </div>
                </div>
              </div>
            </section>
          </div>

          <div className="w-full lg:w-96 space-y-6 lg:sticky lg:top-28">
            <div className="bg-white p-6 rounded-2xl shadow-xl border border-slate-200">
              <img
                src={imgUrl}
                alt={course.title}
                className="w-full aspect-video object-cover rounded-xl mb-6"
              />
              <div className="text-center mb-6">
                <p className="text-sm text-slate-500 font-medium mb-1">Investimento</p>
                <p className="text-4xl font-bold text-primary">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                    course.price,
                  )}
                </p>
              </div>
              {courseLocked ? (
                <div className="mb-4 space-y-3">
                  <LockedBadge className="w-full justify-center" />
                  <LockedCta className="w-full justify-center h-12 text-base" />
                  <p className="text-xs text-center text-slate-500">
                    Ou compre o curso avulso abaixo — a compra libera o acesso a todas as aulas.
                  </p>
                </div>
              ) : null}
              {emBreve ? (
                <p className="rounded-xl border border-[#F1DDA6] bg-[#FFF6DC] p-4 text-center text-sm font-semibold text-[#8A6D1F]">
                  Em breve na plataforma — aguarde o lançamento.
                </p>
              ) : (
                <>
                  <Button
                    size="lg"
                    className="w-full h-14 text-lg font-bold mb-4 shadow-lg shadow-primary/20"
                    onClick={() => setIsCheckoutOpen(true)}
                  >
                    Comprar Curso
                  </Button>
                  <p className="text-xs text-center text-slate-500">
                    Acesso imediato após confirmação do pagamento. Garantia de 7 dias.
                  </p>
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-2"
                onClick={() => {
                  navigator.clipboard.writeText(shareUrl)
                  toast({
                    title: 'Link copiado!',
                    description: 'Compartilhe o curso com seus colegas.',
                  })
                }}
              >
                <Share2 className="w-4 h-4 mr-2" /> Compartilhar
              </Button>
            </div>
            <div className="bg-secondary p-6 rounded-2xl text-white">
              <h3 className="font-serif font-bold text-xl mb-2 text-accent">Dúvidas?</h3>
              <p className="text-sm text-slate-300 mb-4">
                Fale com um consultor para entender se este curso é o ideal para você.
              </p>
              <LeadForm variant="dark" />
            </div>
          </div>
        </div>
      </div>
      <CheckoutModal
        isOpen={isCheckoutOpen}
        setIsOpen={setIsCheckoutOpen}
        itemTitle={course.title}
        price={course.price}
        courseId={course.id}
      />
    </div>
  )
}
