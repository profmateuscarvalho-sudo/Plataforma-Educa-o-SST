import pb from '@/lib/pocketbase/client'
import type { Course } from '@/types'
import type {
  CertificateRecord,
  CertificateSettingsRecord,
} from '@/components/certificate/certificate-data'

/** Item da lista GET /backend/v1/admin/certificados/alunos?course= (hook certificados_admin.js). */
export interface AlunoCertificadoItem {
  user_id: string
  name: string
  email: string
  aulas_concluidas: number
  aulas_total: number
  avaliacoes_feitas: number
  avaliacoes_total: number
  apto: boolean
  certificado: { id: string; code: string } | null
}

/** Resposta de POST /backend/v1/admin/certificados/emitir. */
export interface EmitirAdminResult {
  certificado_id: string
  code?: string
  ja_emitido?: boolean
  email_enviado?: boolean
}

/** Cursos para o select do dialog (id + título, ordenados por -created). */
export async function getCursosSimples(): Promise<{ id: string; title: string }[]> {
  const lista = await pb.collection('courses').getFullList<Pick<Course, 'id' | 'title'>>({
    sort: '-created',
  })
  return lista.map((c) => ({ id: c.id, title: c.title }))
}

/**
 * Alunos com progresso no curso (rota só-admin). Erros voltam em
 * português na resposta — a tela decide como exibir.
 */
export async function getAlunosCertificado(
  courseId: string,
  email?: string,
): Promise<AlunoCertificadoItem[]> {
  let url = `/backend/v1/admin/certificados/alunos?course=${encodeURIComponent(courseId)}`
  if (email && email.trim()) url += `&email=${encodeURIComponent(email.trim())}`
  const res = await pb.send<{ alunos: AlunoCertificadoItem[] }>(url, { method: 'GET' })
  return res?.alunos || []
}

/** Emite em nome do aluno (POST /backend/v1/admin/certificados/emitir). */
export async function emitirCertificadoAdmin(payload: {
  user_id: string
  course_id: string
  student_name: string
  cpf: string
  forcar: boolean
  observacao?: string
}): Promise<EmitirAdminResult> {
  return await pb.send<EmitirAdminResult>('/backend/v1/admin/certificados/emitir', {
    method: 'POST',
    body: JSON.stringify({
      user_id: payload.user_id,
      course_id: payload.course_id,
      student_name: payload.student_name,
      cpf: payload.cpf,
      forcar: payload.forcar,
      observacao: payload.observacao || '',
    }),
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Registro único de configuração do diretor (certificate_settings). */
export async function getCertificateSettings(): Promise<CertificateSettingsRecord | null> {
  const list = await pb.collection('certificate_settings').getList<CertificateSettingsRecord>(1, 1)
  return list.items[0] ?? null
}

/**
 * Grava a configuração do diretor no registro único.
 * Cria o registro quando ele ainda não existe (a regra permite admin criar).
 */
export async function saveCertificateSettings(data: {
  director_name: string
  director_title: string
  director_signature?: File | null
}): Promise<CertificateSettingsRecord> {
  const atual = await getCertificateSettings()

  const payload = new FormData()
  payload.append('director_name', data.director_name)
  payload.append('director_title', data.director_title)
  if (data.director_signature) {
    payload.append('director_signature', data.director_signature)
  }

  if (atual) {
    return await pb.collection('certificate_settings').update(atual.id, payload)
  }
  return await pb.collection('certificate_settings').create(payload)
}

/** Lista completa de certificados emitidos (admin lê tudo — migração 0231). */
export async function getCertificatesEmitidos(): Promise<CertificateRecord[]> {
  const list = await pb.collection('certificates').getFullList<CertificateRecord>({
    sort: '-created',
    expand: 'user',
  })
  return list
}
