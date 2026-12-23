import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Award, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getCertificateStatus } from '@/services/certificates'
import { useAuth } from '@/hooks/use-auth'
import { CertificateEmitModal } from './CertificateEmitModal'

/**
 * Card "Certificado" na lateral da página da aula (Passo 2A).
 * Usa GET /backend/v1/certificados/status?course= (rota logada, mesmo
 * critério do access_guard no servidor) e mostra Aulas x/y e Avaliação
 * feita/pendente. Apto sem certificado: botão amarelo de emitir.
 * Já emitido: botão para abrir /plataforma/certificados/{id}.
 */
export function CertificateCard({ courseId }: { courseId: string }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [status, setStatus] = useState<Awaited<ReturnType<typeof getCertificateStatus>>>(null)
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)

  useEffect(() => {
    if (!user || !courseId) return
    let vivo = true
    setLoading(true)
    getCertificateStatus(courseId)
      .then((s) => {
        if (vivo) setStatus(s)
      })
      .finally(() => {
        if (vivo) setLoading(false)
      })
    return () => {
      vivo = false
    }
  }, [user, courseId])

  if (!user || loading || !status) return null

  const aulasOk = status.aulas_concluidas >= status.aulas_total && status.aulas_total > 0
  const avalOk = status.avaliacoes_feitas >= status.avaliacoes_total && status.avaliacoes_total > 0

  return (
    <div className="p-4 rounded-lg border border-border bg-card space-y-3">
      <div className="flex items-center gap-2">
        <Award className="w-4 h-4 text-primary shrink-0" />
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Certificado
        </h2>
      </div>

      <dl className="text-sm space-y-1">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Aulas</dt>
          <dd className="font-medium">
            {Math.min(status.aulas_concluidas, status.aulas_total)}/{status.aulas_total}
            {aulasOk ? ' ✓' : ''}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">Avaliação</dt>
          <dd className="font-medium">{avalOk ? 'Feita' : 'Pendente'}</dd>
        </div>
      </dl>

      {status.certificado_id ? (
        <Button
          className="w-full min-h-[44px] rounded-full bg-primary text-primary-foreground font-semibold hover:bg-primary/90"
          onClick={() => navigate(`/plataforma/certificados/${status.certificado_id}`)}
        >
          Ver meu certificado
        </Button>
      ) : status.apto ? (
        <Button
          className="w-full min-h-[44px] rounded-full bg-[#E8792B] hover:bg-[#E8792B]/90 text-white font-semibold"
          onClick={() => setModalOpen(true)}
        >
          Emitir meu certificado
        </Button>
      ) : null}

      <CertificateEmitModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        courseId={courseId}
        defaultName={user?.name || ''}
      />
    </div>
  )
}
