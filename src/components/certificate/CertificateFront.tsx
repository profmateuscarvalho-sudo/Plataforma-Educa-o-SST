import { formatCpf, sanitizeCpf } from '@/lib/cpf'
import type { CertificateData } from '@/components/certificate/certificate-data'

const VERDE = '#173F33'
const DOURADO = '#FDBE2D'
const CREME = '#FAF8F3'

/** Data por extenso: "5 de fevereiro de 2026" a partir de issued_at. */
function dataExtenso(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const meses = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ]
  return `${d.getDate()} de ${meses[d.getMonth()]} de ${d.getFullYear()}`
}

/**
 * Frente do certificado (A4 paisagem, 297×210 → 1122×793 px na escala 2).
 * Moldura dupla verde com detalhe dourado nos cantos, logo, título serif,
 * texto central com nome do aluno em destaque, local/data e rodapé com as
 * duas assinaturas (instrutor e diretor).
 */
export function CertificateFront({ data }: { data: CertificateData }) {
  const cpfNumeros = sanitizeCpf(data.cpf)
  const cpfExibicao = cpfNumeros.length === 11 ? formatCpf(cpfNumeros) : data.cpf

  const instrutor = data.instructorsNames || ''
  const temAssinaturaInstrutor = data.instructorSignatureUrls.length > 0

  return (
    <div
      className="relative flex flex-col overflow-hidden rounded-[6px]"
      style={{ width: '1122px', height: '793px', background: CREME, color: '#1C1B18' }}
    >
      {/* Moldura dupla */}
      <div
        aria-hidden="true"
        className="absolute pointer-events-none"
        style={{ inset: '18px', border: `3px solid ${VERDE}` }}
      />
      <div
        aria-hidden="true"
        className="absolute pointer-events-none"
        style={{ inset: '28px', border: `1px solid ${VERDE}55` }}
      />
      {/* Detalhe dourado nos 4 cantos */}
      {[
        { top: 10, left: 10 },
        { top: 10, right: 10 },
        { bottom: 10, left: 10 },
        { bottom: 10, right: 10 },
      ].map((pos, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="absolute w-[26px] h-[26px]"
          style={{ ...pos, background: DOURADO }}
        />
      ))}

      <div className="relative flex h-full flex-col items-center px-[80px] py-[52px] text-center">
        <img
          src="/brand/logo-educacao-sst.png"
          alt="Educação SST"
          width={260}
          height={72}
          className="h-[64px] w-auto object-contain"
        />

        <h1
          className="mt-6 font-serif text-[54px] font-bold tracking-[0.18em]"
          style={{ color: VERDE }}
        >
          CERTIFICADO
        </h1>
        <p
          className="mt-1 text-[15px] font-semibold"
          style={{ color: DOURADO, letterSpacing: '0.55em', paddingLeft: '0.55em' }}
        >
          DE CONCLUSÃO
        </p>

        <p className="mt-8 max-w-[820px] text-[17px] leading-relaxed text-[#3E3A32]">
          Certificamos que{' '}
          <span className="font-serif text-[26px] font-bold" style={{ color: VERDE }}>
            {data.studentName}
          </span>
          {cpfExibicao ? <>, CPF {cpfExibicao}</> : null}, concluiu o curso{' '}
          <span className="font-bold" style={{ color: VERDE }}>
            {data.courseTitle}
          </span>
          , com carga horária de {data.workload || '—'}
          {instrutor ? `, ministrado por ${instrutor}` : ''}, na plataforma Educação SST.
        </p>

        <p className="mt-6 text-[14px] text-[#3E3A32]">
          Presidente Prudente/SP, {dataExtenso(data.issuedAt)}
        </p>

        {/* Rodapé com as duas assinaturas */}
        <div className="mt-auto w-full max-w-[820px]">
          <div className="grid grid-cols-2 gap-12">
            {/* Instrutor */}
            <div className="flex flex-col items-center">
              <div className="flex h-[52px] w-full items-end justify-center">
                {temAssinaturaInstrutor && data.instructorSignatureUrls[0]?.url ? (
                  <img
                    src={data.instructorSignatureUrls[0].url}
                    alt={`Assinatura de ${data.instructorSignatureUrls[0].name}`}
                    className="max-h-[52px] w-auto object-contain"
                  />
                ) : null}
              </div>
              <div aria-hidden="true" className="mt-1 h-px w-full" style={{ background: VERDE }} />
              <p className="mt-2 text-[14px] font-bold" style={{ color: VERDE }}>
                {instrutor || 'Instrutor'}
              </p>
              <p className="text-[12px] text-[#5F5A4F]">Instrutor</p>
            </div>
            {/* Diretor */}
            <div className="flex flex-col items-center">
              <div className="flex h-[52px] w-full items-end justify-center">
                {data.directorSignatureUrl ? (
                  <img
                    src={data.directorSignatureUrl}
                    alt={`Assinatura de ${data.directorName}`}
                    className="max-h-[52px] w-auto object-contain"
                  />
                ) : null}
              </div>
              <div aria-hidden="true" className="mt-1 h-px w-full" style={{ background: VERDE }} />
              <p className="mt-2 text-[14px] font-bold" style={{ color: VERDE }}>
                {data.directorName || 'Direção'}
              </p>
              <p className="text-[12px] text-[#5F5A4F]">{data.directorTitle || 'Diretor'}</p>
            </div>
          </div>
          <p className="mt-5 text-right text-[11px] tracking-wide text-[#5F5A4F]">
            Código {data.code}
          </p>
        </div>
      </div>
    </div>
  )
}
