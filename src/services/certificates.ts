import pb from '@/lib/pocketbase/client'

/** Payload de GET /backend/v1/certificados/status?course= (hook certificados.js). */
export interface CertificateStatus {
  aulas_total: number
  aulas_concluidas: number
  avaliacoes_total: number
  avaliacoes_feitas: number
  apto: boolean
  certificado_id?: string
}

/** Resposta de POST /backend/v1/certificados/emitir. */
export interface EmitCertificateResult {
  certificado_id: string
  code?: string
  ja_emitido?: boolean
}

/**
 * Status do certificado do curso para o usuário logado
 * (GET /backend/v1/certificados/status?course=).
 * Requer autenticação; devolve null quando a rota falha (ex.: 401).
 */
export const getCertificateStatus = async (courseId: string): Promise<CertificateStatus | null> => {
  if (!courseId) return null
  try {
    return await pb.send<CertificateStatus>(
      `/backend/v1/certificados/status?course=${encodeURIComponent(courseId)}`,
      { method: 'GET' },
    )
  } catch {
    return null
  }
}

/**
 * Emite o certificado do curso (POST /backend/v1/certificados/emitir).
 * CPF no formato mascarado 000.000.000-00 — é o mesmo validador do
 * create_payment (aceita mascarado, o servidor sanitiza).
 * Erros voltam em português na resposta da rota.
 */
export const emitCertificate = async (
  courseId: string,
  studentName: string,
  cpfMascarado: string,
): Promise<EmitCertificateResult> => {
  const res = await pb.send<EmitCertificateResult>('/backend/v1/certificados/emitir', {
    method: 'POST',
    body: JSON.stringify({
      course_id: courseId,
      student_name: studentName,
      cpf: cpfMascarado,
    }),
    headers: { 'Content-Type': 'application/json' },
  })
  return res
}
