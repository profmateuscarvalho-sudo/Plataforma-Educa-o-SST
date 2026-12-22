import { useEffect, useRef, useState } from 'react'
import { useMentorshipHorarios } from '@/hooks/use-mentorship-horarios'

export type VagaFase = 'carregando' | 'com-vaga' | 'sem-vaga'

/** "AAAA-MM" do mês seguinte ao informado (ou do atual). */
function mesSeguinte(mes?: string): string {
  const base = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : ''
  const agora = new Date(Date.now() + 3 * 3600 * 1000)
  const [ano, num] = base
    ? base.split('-').map(Number)
    : [agora.getUTCFullYear(), agora.getUTCMonth() + 1]
  const prox = new Date(Date.UTC(ano, num, 1))
  return prox.toISOString().slice(0, 7)
}

/** Consulta a MESMA rota pública do calendário de reserva
 * (GET /backend/v1/mentorias/{id}/horarios): mês corrente e, sem slot livre,
 * o mês seguinte. Se a rota falhar, assume 'com-vaga' — mostrar é sempre
 * melhor que esconder por erro técnico. Compartilhado pela listagem pública
 * (/mentorias) e pela área de mentorias do Hub. */
export function useMentorshipVaga(mentorshipId: string): VagaFase {
  const { horarios, loading, error, fetchMes } = useMentorshipHorarios(mentorshipId)
  const [fase, setFase] = useState<VagaFase>('carregando')
  const jaConsultouProximoMes = useRef(false)

  useEffect(() => {
    if (loading) return
    if (error) {
      setFase('com-vaga')
      return
    }
    if (!horarios) return
    const temSlot =
      (horarios.total || 0) > 0 || (horarios.days || []).some((d) => (d.slots || []).length > 0)
    if (temSlot) {
      setFase('com-vaga')
      return
    }
    if (!jaConsultouProximoMes.current) {
      jaConsultouProximoMes.current = true
      fetchMes(mesSeguinte(horarios.mes))
      return
    }
    setFase('sem-vaga')
  }, [horarios, loading, error, fetchMes])

  return fase
}
