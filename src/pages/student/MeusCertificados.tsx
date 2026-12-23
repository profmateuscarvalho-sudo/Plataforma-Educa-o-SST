import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { ArrowLeft, Award } from 'lucide-react'
import { Button } from '@/components/ui/button'
import pb from '@/lib/pocketbase/client'
import type { CertificateRecord } from '@/components/certificate/certificate-data'

/**
 * /plataforma/meus-certificados — lista completa dos certificados do aluno
 * (coleção certificates, regra dono-lê). Cada item leva à página do
 * certificado /plataforma/certificados/{id}.
 */
export default function MeusCertificados() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [certificados, setCertificados] = useState<CertificateRecord[]>([])
  const [carregando, setCarregando] = useState(true)
  const [falhou, setFalhou] = useState(false)

  useEffect(() => {
    if (!loading && !user) {
      navigate('/login?redirect=/plataforma/meus-certificados')
    }
  }, [loading, user, navigate])

  useEffect(() => {
    if (!user) return
    let vivo = true
    pb.collection('certificates')
      .getFullList<CertificateRecord>({
        filter: `user="${user.id}"`,
        sort: '-issued_at,-created',
      })
      .then((lista) => {
        if (vivo) {
          setCertificados(lista)
          setCarregando(false)
        }
      })
      .catch(() => {
        if (vivo) {
          setFalhou(true)
          setCarregando(false)
        }
      })
    return () => {
      vivo = false
    }
  }, [user])

  if (loading || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F3EC]">
        <span className="text-[#5F5A4F]">Carregando...</span>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-[#F6F3EC] pb-24">
      <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-8">
        <Button
          variant="outline"
          onClick={() => navigate('/plataforma')}
          className="mb-6 h-11 rounded-full border-[#E6E0D2] bg-white px-5 font-semibold hover:bg-[#F4F1E8]"
        >
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> Voltar ao Hub
        </Button>

        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E3F1E8] text-[#1C1B18]">
            <Award className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="font-serif text-[26px] font-bold text-[#1C1B18]">Meus certificados</h1>
        </div>

        {carregando ? (
          <p className="text-[#5F5A4F]">Carregando certificados...</p>
        ) : falhou ? (
          <p className="text-destructive">Não foi possível carregar seus certificados.</p>
        ) : certificados.length === 0 ? (
          <div className="rounded-[14px] border border-[#E6E0D2] bg-white p-8 text-center">
            <p className="text-[#5F5A4F]">
              Você ainda não tem certificados. Conclua um curso para emitir o seu.
            </p>
            <Button
              asChild
              className="mt-4 min-h-[48px] rounded-full bg-[#1F3A2E] font-bold text-[#F4F1E8] hover:bg-[#2A4D3D]"
            >
              <Link to="/plataforma?view=cursos">Ver cursos</Link>
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {certificados.map((c) => (
              <li
                key={c.id}
                className="flex flex-col rounded-[14px] border border-[#E6E0D2] bg-white p-5"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A8375]">
                  {c.code}
                </p>
                <h2 className="mt-1 line-clamp-2 font-serif text-lg font-bold leading-snug text-[#1C1B18]">
                  {c.course_title}
                </h2>
                <p className="mt-1 text-[13px] text-[#5C574C]">
                  Emitido em{' '}
                  {(c.issued_at || c.created || '').slice(0, 10).split('-').reverse().join('/')}
                </p>
                {c.workload ? (
                  <p className="mt-0.5 text-[13px] text-[#5C574C]">Carga horária: {c.workload}</p>
                ) : null}
                <div className="mt-4 flex">
                  <Button
                    asChild
                    className="w-full min-h-[44px] rounded-full bg-[#1F3A2E] font-bold text-[#F4F1E8] hover:bg-[#2A4D3D]"
                  >
                    <Link to={`/plataforma/certificados/${c.id}`}>Ver certificado</Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
