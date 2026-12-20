// Card "Agenda SST" da seção Desenvolver do Hub (TODOS os planos, inclusive
// Free): ícone + título "Agenda SST" e subtítulo; abaixo, os 3 próximos eventos
// publicados em LISTA VERTICAL (um por linha, largura toda do card), cada um com
// o bloco de data colorido por tipo (com intervalo, ex.: "1–30 ABR" ou "MAR–NOV"),
// o título e a linha "tipo · modalidade"; no fim, o link "Ver agenda completa →".
// A leitura usa a listagem PÚBLICA da sst_agenda (listRule libera
// status='publicado' sem login), então funciona para qualquer aluno; qualquer
// falha é silenciosa e esconde só a lista — nunca quebra o Hub.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays } from 'lucide-react'
import { listarProximosEventos, localEvento, type EventoAgenda } from '@/services/sst-agenda'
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
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E3F1E8] text-[#1C1B18]">
          <CalendarDays className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-[14px] font-bold leading-tight text-[#1C1B18]">Agenda SST</h3>
          <p className="mt-0.5 text-[12px] leading-snug text-[#5C574C]">
            Datas do setor: congressos, feiras e campanhas
          </p>
        </div>
      </div>

      {eventos.length > 0 && (
        <ul className="mt-3 flex flex-col">
          {eventos.map((ev) => (
            <li
              key={ev.id}
              className="flex items-center gap-3 border-b border-[#EEE9DC] py-2.5 last:border-b-0"
            >
              <BlocoData evento={ev} compacto />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[13px] font-bold leading-snug text-[#1C1B18]">
                  {ev.title}
                </p>
                <p className="truncate text-[12px] text-[#5C574C]">
                  {[ev.type, localEvento(ev)].filter(Boolean).join(' · ')}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {eventos.length === 0 && !falhou && (
        <p className="mt-3 text-[12.5px] text-[#8A8375]">
          Nenhum evento futuro publicado por enquanto.
        </p>
      )}

      <div className="mt-2 text-right">
        <Link
          to="/agenda-sst"
          className="inline-flex text-[12.5px] font-bold text-[#1F3A2E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] rounded-sm"
        >
          Ver agenda completa <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  )
}
