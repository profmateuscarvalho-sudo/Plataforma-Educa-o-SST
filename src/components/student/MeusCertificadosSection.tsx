// Card "Meus certificados" do Hub: lista os certificados do aluno logado
// (coleção certificates, regra dono-lê da migração 0230) com curso, data de
// emissão e botão "Ver" → /plataforma/certificados/{id}. some inteiro quando
// o aluno não tem nenhum certificado — nunca quebra o Hub.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import type { CertificateRecord } from '@/components/certificate/certificate-data'

export function MeusCertificadosSection({ userId }: { userId?: string }) {
  const [certificados, setCertificados] = useState<CertificateRecord[]>([])
  const [carregado, setCarregado] = useState(false)

  useEffect(() => {
    if (!userId) return
    let vivo = true
    pb.collection('certificates')
      .getFullList<CertificateRecord>({
        filter: `user="${userId}"`,
        sort: '-issued_at,-created',
      })
      .then((lista) => {
        if (vivo) {
          setCertificados(lista)
          setCarregado(true)
        }
      })
      .catch(() => {
        if (vivo) setCarregado(true)
      })
    return () => {
      vivo = false
    }
  }, [userId])

  if (!userId || (carregado && certificados.length === 0)) return null

  return (
    <section
      aria-label="Meus certificados"
      className="mt-[14px] rounded-[14px] border border-[#E6E0D2] bg-white p-4"
    >
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E3F1E8] text-[#1C1B18]">
          <Award className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[14px] font-bold leading-tight text-[#1C1B18]">Meus certificados</h3>
          <p className="mt-0.5 text-[12px] leading-snug text-[#5C574C]">
            Cursos concluídos com emissão liberada
          </p>
        </div>
      </div>

      <ul className="mt-3 flex flex-col">
        {certificados.map((c) => (
          <li
            key={c.id}
            className="flex items-center gap-3 border-b border-[#EEE9DC] py-2.5 last:border-b-0"
          >
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[13px] font-bold leading-snug text-[#1C1B18]">
                {c.course_title}
              </p>
              <p className="truncate text-[12px] text-[#5C574C]">
                Emitido em{' '}
                {(c.issued_at || c.created || '').slice(0, 10).split('-').reverse().join('/')}
                {c.workload ? ` · ${c.workload}` : ''}
              </p>
            </div>
            <Link
              to={`/plataforma/certificados/${c.id}`}
              className="shrink-0 rounded-full border border-[#1F3A2E] px-3 py-1 text-[12px] font-bold text-[#1F3A2E] hover:bg-[#F4F1E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
            >
              Ver
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
