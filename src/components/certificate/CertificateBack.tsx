import type { CertificateData } from '@/components/certificate/certificate-data'

const VERDE = '#173F33'
const DOURADO = '#FDBE2D'
const CREME = '#FAF8F3'

/**
 * Verso do certificado (A4 paisagem): "Conteúdo programático" + título do
 * curso, módulos numerados com os tópicos (um por linha) em 2 colunas e a
 * carga horária + professor no rodapé. Mesma moldura da frente.
 */
export function CertificateBack({
  data,
  modules,
}: {
  data: CertificateData
  modules: { title: string; topics?: string; order?: number }[]
}) {
  const comTopicos = modules.filter((m) => (m.topics || '').trim().length > 0)
  const lista = comTopicos.length > 0 ? comTopicos : modules

  const colA = lista.filter((_, i) => i % 2 === 0)
  const colB = lista.filter((_, i) => i % 2 === 1)

  const coluna = (itens: typeof lista, deslocamento: number) => (
    <div className="flex-1 min-w-0 flex flex-col gap-[14px]">
      {itens.map((m) => {
        const indice = lista.indexOf(m) + 1 + deslocamento
        const topicos = (m.topics || '')
          .split('\n')
          .map((t) => t.trim())
          .filter(Boolean)
        return (
          <div key={`${m.title}-${indice}`}>
            <p className="font-bold text-[13.5px] leading-snug" style={{ color: VERDE }}>
              {indice}. {m.title}
            </p>
            {topicos.length > 0 && (
              <ul className="mt-1 space-y-[2px]">
                {topicos.map((t, ti) => (
                  <li
                    key={`${indice}-${ti}`}
                    className="text-[11.5px] leading-snug text-[#3E3A32] flex gap-1.5"
                  >
                    <span aria-hidden="true" style={{ color: DOURADO }}>
                      •
                    </span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )

  return (
    <div
      className="relative flex flex-col overflow-hidden rounded-[6px]"
      style={{ width: '1122px', height: '793px', background: CREME, color: '#1C1B18' }}
    >
      {/* Moldura dupla (idêntica à frente) */}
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

      <div className="relative flex h-full flex-col px-[80px] py-[64px]">
        <div className="text-center">
          <h2
            className="font-serif text-[34px] font-bold tracking-[0.12em]"
            style={{ color: VERDE }}
          >
            CONTEÚDO PROGRAMÁTICO
          </h2>
          <p className="mt-1 text-[16px] text-[#3E3A32]">{data.courseTitle}</p>
          <div
            aria-hidden="true"
            className="mx-auto mt-4 h-[2px] w-[120px]"
            style={{ background: DOURADO }}
          />
        </div>

        {lista.length > 0 ? (
          <div className="mt-7 flex flex-1 gap-[48px] overflow-hidden">
            {coluna(colA, 0)}
            {colB.length > 0 && coluna(colB, 0)}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-[14px] text-[#5F5A4F]">
              Conteúdo programático não publicado para este curso.
            </p>
          </div>
        )}

        <div className="mt-6 border-t pt-4 text-center" style={{ borderColor: `${VERDE}55` }}>
          <p className="text-[12.5px] text-[#3E3A32]">
            <span className="font-bold" style={{ color: VERDE }}>
              Carga horária:
            </span>{' '}
            {data.workload || '—'}
            {data.instructorsNames ? (
              <>
                <span className="mx-3" aria-hidden="true" style={{ color: DOURADO }}>
                  |
                </span>
                <span className="font-bold" style={{ color: VERDE }}>
                  Professor(es):
                </span>{' '}
                {data.instructorsNames}
              </>
            ) : null}
          </p>
        </div>
      </div>
    </div>
  )
}
