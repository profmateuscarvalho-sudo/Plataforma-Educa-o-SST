// Card "Agenda SST" da seção Desenvolver do Hub (TODOS os planos, inclusive
// Free): título + os 3 próximos eventos publicados (data + título) e link
// "Ver agenda completa" para /agenda-sst. A leitura usa a listagem PÚBLICA da
// sst_agenda (listRule libera status='publicado' sem login), então funciona
// para qualquer aluno; qualquer falha é silenciosa e esconde só a lista —
// nunca quebra o Hub.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { listarProximosEventos, type EventoAgenda } from '@/services/sst-agenda'
import { EventoLinhaHub } from '@/components/agenda/EventoCard'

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
      className="rounded-[14px] border border-[#E6E0D2] bg-white p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E3F1E8] text-[#1C1B18]">
          <CalendarDays className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold leading-tight text-[#1C1B18]">Agenda SST</h3>
          <p className="mt-0.5 text-[12.5px] leading-snug text-[#5C574C]">
            Datas do setor: congressos, feiras e campanhas
          </p>
        </div>
      </div>

      {eventos.length > 0 && (
        <ul className="mt-3 border-t border-[#EEE9DC]">
          {eventos.map((ev) => (
            <EventoLinhaHub key={ev.id} evento={ev} />
          ))}
        </ul>
      )}
      {eventos.length === 0 && !falhou && (
        <p className="mt-3 border-t border-[#EEE9DC] pt-3 text-[12.5px] text-[#8A8375]">
          Nenhum evento futuro publicado por enquanto.
        </p>
      )}

      <Link
        to="/agenda-sst"
        className="mt-3 inline-flex text-[13px] font-bold text-[#1F3A2E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
      >
        Ver agenda completa <span aria-hidden="true">→</span>
      </Link>
    </section>
  )
}
