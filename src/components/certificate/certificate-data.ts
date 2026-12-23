import pb from '@/lib/pocketbase/client'
import type { Course, Module } from '@/types'

/** Registro da coleção `certificates` (migração 0230). */
export interface CertificateRecord {
  id: string
  user: string
  course: string
  code: string
  student_name: string
  cpf?: string
  workload?: string
  course_title: string
  instructors_names?: string
  issued_at?: string
  created?: string
  expand?: { course?: Course }
}

/** Registro único da coleção `certificate_settings` (migração 0230). */
export interface CertificateSettingsRecord {
  id: string
  director_signature?: string
  director_name?: string
  director_title?: string
}

/** Dados prontos para as folhas do certificado. */
export interface CertificateData {
  studentName: string
  cpf: string
  courseTitle: string
  workload: string
  instructorsNames: string
  issuedAt: string
  code: string
  directorName: string
  directorTitle: string
  directorSignatureUrl: string
  instructorSignatureUrls: { name: string; url: string }[]
}

/** Busca o certificado pelo id (a regra da coleção já limita ao dono; admin lê via rota? não — admin também é permitido pela regra? não). */
export async function getCertificate(id: string): Promise<CertificateRecord | null> {
  try {
    return await pb.collection('certificates').getOne<CertificateRecord>(id)
  } catch {
    return null
  }
}

/** Registro único de configuração do diretor (leitura autenticada). */
export async function getCertificateSettings(): Promise<CertificateSettingsRecord | null> {
  try {
    const lista = await pb
      .collection('certificate_settings')
      .getList<CertificateSettingsRecord>(1, 1)
    return lista.items[0] ?? null
  } catch {
    return null
  }
}

/**
 * Curso com os instrutores expandidos (assinatura vem de instructors.signature,
 * migração 0230). O dono do certificado tem acesso ao curso (concluiu), e a
 * leitura pública de title/instructors já está liberada desde 0206/0223.
 */
export async function getCertificateCourse(courseId: string): Promise<Course | null> {
  try {
    return await pb.collection('courses').getOne<Course>(courseId, {
      expand: 'instructors',
    })
  } catch {
    return null
  }
}

/** Monta os dados das folhas a partir dos registros carregados. */
export function buildCertificateData(
  cert: CertificateRecord,
  settings: CertificateSettingsRecord | null,
  course: Course | null,
): CertificateData {
  const instrutores = course?.expand?.instructors ?? []

  const assinaturasProfessores = instrutores
    .filter((i) => !!i.signature)
    .map((i) => ({
      name: i.name,
      url: pb.files.getUrl(i as never, i.signature, { thumb: '0x0' }),
    }))

  // Fallback: nomes gravados no certificado quando o expand falhar.
  const nomesCert = (cert.instructors_names || '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean)

  const nomesAssinaturas = assinaturasProfessores.map((a) => a.name)
  const nomesFinais = nomesAssinaturas.length > 0 ? nomesAssinaturas : nomesCert

  return {
    studentName: cert.student_name || '',
    cpf: cert.cpf || '',
    courseTitle: cert.course_title || course?.title || '',
    workload: cert.workload || course?.workload || '',
    instructorsNames: nomesFinais.join(', '),
    issuedAt: cert.issued_at || cert.created || '',
    code: cert.code || '',
    directorName: settings?.director_name || '',
    directorTitle: settings?.director_title || 'Diretor',
    directorSignatureUrl: settings?.director_signature
      ? pb.files.getUrl(settings as never, settings.director_signature, { thumb: '0x0' })
      : '',
    instructorSignatureUrls: assinaturasProfessores,
  }
}
