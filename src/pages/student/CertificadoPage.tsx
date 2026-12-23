import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/hooks/use-auth'
import { ArrowLeft, Download, Loader2, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getCourseModules } from '@/services/curriculum'
import type { Module } from '@/types'
import {
  buildCertificateData,
  getCertificate,
  getCertificateCourse,
  getCertificateSettings,
  type CertificateData,
} from '@/components/certificate/certificate-data'
import { CertificateFront } from '@/components/certificate/CertificateFront'
import { CertificateBack } from '@/components/certificate/CertificateBack'
import { baixarCertificadoPdf } from '@/components/certificate/certificate-pdf'
import { getErrorMessage } from '@/lib/form-errors'

const LARGURA_FOLHA = 1122
const ALTURA_FOLHA = 793

/**
 * Página do certificado (Passo 2B): /plataforma/certificados/:id
 * Frente e verso em folhas A4 paisagem (297×210, escala 2 = 1122×793),
 * escaladas por transform conforme a largura disponível, sem cortes.
 * Acesso: só o dono do certificado (a list/view da coleção já limita a
 * user = @request.auth.id) — quem não é dono recebe "não encontrado".
 */
export default function CertificadoPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user, loading } = useAuth()

  const [data, setData] = useState<CertificateData | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'negado'>('carregando')
  const [gerando, setGerando] = useState(false)
  const [pdfErro, setPdfErro] = useState<string | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const frenteRef = useRef<HTMLDivElement>(null)
  const versoRef = useRef<HTMLDivElement>(null)
  const [escala, setEscala] = useState(1)

  useEffect(() => {
    let vivo = true
    if (!id) {
      setEstado('negado')
      return
    }
    ;(async () => {
      try {
        const cert = await getCertificate(id)
        if (!vivo) return
        if (!cert) {
          setEstado('negado')
          return
        }
        const [settings, course] = await Promise.all([
          getCertificateSettings(),
          getCertificateCourse(cert.course),
        ])
        if (!vivo) return
        setData(buildCertificateData(cert, settings, course))
        getCourseModules(cert.course)
          .then((mods) => {
            if (vivo) setModules(mods)
          })
          .catch(() => {})
        setEstado('pronto')
      } catch {
        if (vivo) setEstado('negado')
      }
    })()
    return () => {
      vivo = false
    }
  }, [id])

  // Escala: as folhas cabem na largura disponível (mín. 1, sem cortes).
  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const medir = () => {
      const largura = el.clientWidth
      if (largura > 0) setEscala(Math.min(1, largura / LARGURA_FOLHA))
    }
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [estado])

  const baixarPdf = useCallback(async () => {
    setPdfErro(null)
    const frente = frenteRef.current
    const verso = versoRef.current
    if (!frente || !verso) {
      setPdfErro('Não foi possível montar as páginas do PDF.')
      return
    }
    setGerando(true)
    try {
      await baixarCertificadoPdf({
        frente,
        verso,
        nomeArquivo: `certificado-${data?.code || id || 'educacao-sst'}.pdf`,
      })
    } catch (err) {
      setPdfErro(getErrorMessage(err))
    } finally {
      setGerando(false)
    }
  }, [data?.code, id])

  if (loading || (estado === 'carregando' && !data)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F3EC]">
        <Loader2 className="h-6 w-6 animate-spin text-[#5F5A4F]" aria-label="Carregando" />
      </div>
    )
  }

  if (!user) {
    navigate('/login?redirect=' + encodeURIComponent('/plataforma/certificados/' + (id || '')))
    return null
  }

  if (estado === 'negado' || !data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FBEAEA] text-destructive">
          <ShieldAlert className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="font-serif text-2xl font-bold">Certificado não encontrado</h1>
        <p className="max-w-sm text-muted-foreground">
          Você não tem acesso a este certificado ou ele não existe.
        </p>
        <Button asChild className="min-h-[48px] rounded-full">
          <Link to="/plataforma">Voltar ao Hub</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-[#F6F3EC] pb-24">
      <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-8">
        {/* Botões fora das folhas */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="outline"
            onClick={() => navigate('/plataforma')}
            className="h-11 rounded-full border-[#E6E0D2] bg-white px-5 font-semibold hover:bg-[#F4F1E8]"
          >
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" /> Voltar ao curso
          </Button>
          <div className="flex flex-col items-end gap-1">
            <Button
              onClick={baixarPdf}
              disabled={gerando}
              className="h-11 rounded-full bg-[#1F3A2E] px-5 font-bold text-[#F4F1E8] hover:bg-[#2A4D3D]"
            >
              {gerando ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              Baixar PDF
            </Button>
            {pdfErro && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {pdfErro}
              </p>
            )}
          </div>
        </div>

        {/* Folhas escaladas conforme a largura disponível */}
        <div ref={containerRef} className="w-full space-y-6">
          {/* Frente: o wrapper leva a ref (html2canvas captura a folha em
              tamanho real dentro do wrapper escalado). */}
          <div className="overflow-hidden" style={{ height: ALTURA_FOLHA * escala }}>
            <div style={{ transform: `scale(${escala})`, transformOrigin: 'top left' }}>
              <div ref={frenteRef} className="w-fit">
                <CertificateFront data={data} />
              </div>
            </div>
          </div>
          <div className="overflow-hidden" style={{ height: ALTURA_FOLHA * escala }}>
            <div style={{ transform: `scale(${escala})`, transformOrigin: 'top left' }}>
              <div ref={versoRef} className="w-fit">
                <CertificateBack data={data} modules={modules} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
