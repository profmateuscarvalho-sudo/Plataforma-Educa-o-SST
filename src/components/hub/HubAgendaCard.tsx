// Card "Agenda SST" da seção Desenvolver do Hub (TODOS os planos, inclusive
// Free): topo com ícone + "Agenda SST" à esquerda e "Ver agenda completa →" à
// direita; abaixo, os 3 próximos eventos publicados LADO A LADO (3 colunas
// iguais no desktop, rolagem horizontal no celular), cada um com o bloco de
// data colorido por tipo (com intervalo, ex.: "1–30 ABR") e o título em até 2
// linhas — sem linha de tipo/modalidade. A leitura usa a listagem PÚBLICA da
// sst_agenda (listRule libera status='publicado' sem login), então funciona
// para qualquer aluno; qualquer falha é silenciosa e esconde só a lista —
// nunca quebra o Hub.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { listarProximosEventos, type EventoAgenda } from '@/services/sst-agenda'
import { BlocoData } from '@/components/agenda/EventoCard'

export function HubAgendaCard() {
  const [eventos, setEventos] = useState<EventoAgenda[]>([])
  const [falhou, setFalhou] = useState(false)

  useEffect(() => {
    let vivo = true
    listarProximosEventos()
      .then((lista) => {
        if (!vivo) return
        setEventos(lista.slice(0, 3))
        setFalhou(false)
      })
      .catch(() => {
        if (vivo) {
          setEventos([])
          setFalhou(true)
        }
      })
    return () => {
      vivo = false
    }
  }, [])

  return (
    <section
      aria-label="Agenda SST — próximos eventos do setor"
      className="mt-[14px] rounded-[14px] border border-[#E6E0D2] bg-white p-4"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E3F1E8] text-[#1C1B18]">
          <CalendarDays className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
        </span>
        <h3 className="text-[14px] font-bold leading-tight text-[#1C1B18]">Agenda SST</h3>
        <Link
          to="/agenda-sst"
          className="ml-auto inline-flex shrink-0 text-[12.5px] font-bold text-[#1F3A2E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] rounded-sm"
        >
          Ver agenda completa <span aria-hidden="true">→</span>
        </Link>
      </div>

      {eventos.length > 0 && (
        <ul className="mt-3 flex gap-3 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:pb-0">
          {eventos.map((ev) => (
            <li key={ev.id} className="flex min-w-[210px] items-center gap-2.5 sm:min-w-0">
              <BlocoData evento={ev} compacto />
              <p className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-[#1C1B18]">
                {ev.title}
              </p>
            </li>
          ))}
        </ul>
      )}
      {eventos.length === 0 && !falhou && (
        <p className="mt-3 text-[12.5px] text-[#8A8375]">
          Nenhum evento futuro publicado por enquanto.
        </p>
      )}
    </section>
  )
}
