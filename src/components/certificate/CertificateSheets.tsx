import { CertificateFront } from '@/components/certificate/CertificateFront'
import { CertificateBack } from '@/components/certificate/CertificateBack'
import type { CertificateData } from '@/components/certificate/certificate-data'

/**
 * As duas folhas A4 paisagem empilhadas (frente + verso). Elas são renderizadas
 * em tamanho fixo (1122×793) e a página aplica transform scale conforme a
 * largura disponível — sem cortes em telas pequenas.
 */
export function CertificateSheets({
  data,
  modules,
}: {
  data: CertificateData
  modules: { title: string; topics?: string; order?: number }[]
}) {
  return (
    <div className="flex flex-col items-center gap-6">
      <CertificateFront data={data} />
      <CertificateBack data={data} modules={modules} />
    </div>
  )
}
