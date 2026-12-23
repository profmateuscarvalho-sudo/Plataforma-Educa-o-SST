import pb from '@/lib/pocketbase/client'
import type {
  CertificateRecord,
  CertificateSettingsRecord,
} from '@/components/certificate/certificate-data'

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
