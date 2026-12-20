// Página pública /agenda-sst — acessível SEM login, visual do site público
// (mesmo Layout/Header/Footer das outras páginas públicas). Lista os eventos
// publicados da sst_agenda (listRule pública) AGRUPADOS POR MÊS, com filtros
// em pílulas/selects (mês, tipo, modalidade, UF, "Só gratuitos"), link
// discreto para os eventos passados e botão "Sugerir um evento".
// Visual: faixa de topo em degradê verde (tema do Hub), barra de filtros branca
// sobreposta e grade de cartões compactos (2 colunas no desktop, 1 no celular).
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronDown, Loader2 } from 'lucide-react'
import { EventoCard } from '@/components/agenda/EventoCard'
import {
  AGENDA_MODALIDADES,
  AGENDA_TIPOS,
  agruparPorMes,
  chaveMes,
  type EventoAgenda,
} from '@/services/sst-agenda'
import { listarEventosPassados, listarProximosEventos } from '@/services/sst-agenda'
import { withUtms } from '@/lib/utm'
import { useAuth } from '@/hooks/use-auth'

type Filtros = {
  mes: string // "2027-3" (0-based) ou ""
  tipo: string
  modalidade: string
  uf: string
  soGratuitos: boolean
}

const FILTROS_INICIAIS: Filtros = { mes: '', tipo: '', modalidade: '', uf: '', soGratuitos: false }

function SelectFiltro({
  label,
  value,
  onChange,
  opcoes,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  opcoes: { value: string; label: string }[]
}) {
  const id = `filtro-${label.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <div className="relative shrink-0">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full appearance-none rounded-full border border-[#E6E0D2] bg-white pl-3.5 pr-7 text-[12.5px] font-semibold text-[#1C1B18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
      >
        {opcoes.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8A8375]"
        aria-hidden="true"
      />
    </div>
  )
}

// Pílula de toggle ("Só gratuitos" / "Passados" na listagem).
function Pilula({
  ativo,
  onClick,
  children,
  ariaPressed,
}: {
  ativo: boolean
  onClick: () => void
  children: React.ReactNode
  ariaPressed?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ariaPressed}
      className={
        'inline-flex h-8 shrink-0 items-center rounded-full px-3.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] ' +
        (ativo
          ? 'bg-[#1C1B18] text-[#FAF8F3]'
          : 'border border-[#E6E0D2] bg-white text-[#1C1B18] hover:bg-[#F4F1E8]')
      }
    >
      {children}
    </button>
  )
}

/** Cabeçalho pequeno do mês: "ABRIL 2027" com uma linha fina ao lado. */
function CabecalhoMes({ texto }: { texto: string }) {
  return (
    <div className="mb-3 flex items-center gap-3" role="presentation">
      <span className="shrink-0 text-[12px] font-bold uppercase tracking-[0.12em] text-[#8A6A10]">
        {texto.replace(' de ', ' ')}
      </span>
      <span className="h-px flex-1 bg-[#E6DCC4]" aria-hidden="true" />
    </div>
  )
}

export default function AgendaSST() {
  const { user } = useAuth()
  const location = useLocation()
  // "Sugerir um evento": preserva UTMs da URL atual como o padrão do site.
  const linkSugerir = user
    ? '/plataforma/agenda-sst/sugerir'
    : `/login?redirect=${encodeURIComponent('/plataforma/agenda-sst/sugerir')}`
  const linkSugerirComUtms = withUtms(linkSugerir, location.search)
  const [proximos, setProximos] = useState<EventoAgenda[]>([])
  const [passados, setPassados] = useState<EventoAgenda[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(false)
  const [verPassados, setVerPassados] = useState(false)
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_INICIAIS)

  useEffect(() => {
    let vivo = true
    setCarregando(true)
    // Carrega futuros e passados de uma vez (a página alterna entre eles sem
    // nova busca — a coleção é pequena e a regra pública já limita).
    Promise.all([listarProximosEventos(), listarEventosPassados()])
      .then(([futuros, anteriores]) => {
        if (!vivo) return
        setProximos(futuros)
        setPassados(anteriores)
        setErro(false)
      })
      .catch(() => {
        if (vivo) setErro(true)
      })
      .finally(() => {
        if (vivo) setCarregando(false)
      })
    return () => {
      vivo = false
    }
  }, [])

  // Mês da URL do evento no formato "AAAA-M" (0-based, como em agruparPorMes).
  const opcoesMes = useMemo(() => {
    const chaves = new Set<string>()
    for (const e of proximos) {
      chaves.add(chaveMes(e.start_date))
    }
    return [...chaves]
      .sort((a, b) => {
        const [ay, am] = a.split('-').map(Number)
        const [by, bm] = b.split('-').map(Number)
        return ay === by ? am - bm : ay - by
      })
      .map((chave) => {
        const [y, m] = chave.split('-').map(Number)
        const nome = new Date(y, m, 1).toLocaleDateString('pt-BR', { month: 'long' })
        return { value: chave, label: `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${y}` }
      })
  }, [proximos])

  const ufs = useMemo(
    () => [...new Set(proximos.map((e) => e.uf?.trim()).filter(Boolean))].sort(),
    [proximos],
  )

  const base = verPassados ? passados : proximos
  const filtrados = useMemo(() => {
    return base.filter((e) => {
      if (filtros.mes) {
        if (chaveMes(e.start_date) !== filtros.mes) return false
      }
      if (filtros.tipo && e.type !== filtros.tipo) return false
      if (filtros.modalidade && e.mode !== filtros.modalidade) return false
      if (filtros.uf && e.uf?.trim() !== filtros.uf) return false
      if (filtros.soGratuitos && e.price !== 'Gratuito') return false
      return true
    })
  }, [base, filtros])

  // Passados: meses na ordem INVERSA (mais recente primeiro), eventos decrescentes.
  const grupos = useMemo(() => agruparPorMes(filtrados, verPassados), [filtrados, verPassados])
  const temFiltro = Object.entries(filtros).some(([, v]) => v !== '' && v !== false)

  return (
    <div className="min-h-[calc(100dvh-80px)] bg-[#FAF8F3] pb-16">
      <div className="mx-auto max-w-5xl px-4 pt-8">
        {/* Faixa de topo: degradê verde do tema do Hub + brilho amarelo à direita */}
        <header
          className="relative overflow-hidden rounded-[24px] px-6 py-8 text-white sm:px-10 sm:py-10"
          style={{
            background:
              'radial-gradient(700px 460px at 92% 30%, rgba(253,190,45,0.38), transparent 60%), linear-gradient(120deg, #0E5A3C 0%, #17784F 48%, #3FA36F 100%)',
            minHeight: 220,
          }}
        >
          <div className="flex h-full flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div className="min-w-0">
              <span className="inline-flex items-center rounded-full bg-[#FBBF2D] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1C1B18]">
                Agenda SST
              </span>
              <h1 className="mt-3 font-serif text-[32px] font-bold leading-tight text-white sm:text-[40px]">
                Eventos de SST
              </h1>
              <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/80">
                Congressos, feiras, cursos, lives e datas importantes da segurança e saúde no
                trabalho
              </p>
            </div>
            <Link
              to={linkSugerirComUtms}
              className="inline-flex h-11 shrink-0 items-center self-start rounded-full bg-[#FDBE2D] px-6 text-sm font-bold text-[#1C1B18] transition-colors hover:bg-[#e0a724] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:self-auto"
            >
              Sugerir um evento
            </Link>
          </div>
        </header>

        {/* Filtros: barra branca arredondada sobreposta à faixa (-24px), uma linha */}
        <section
          aria-label="Filtros da agenda"
          className="relative z-10 -mt-6 mb-8 rounded-[20px] border border-[#ECE6D8] bg-white p-3 shadow-[0_10px_30px_rgba(28,27,24,0.08)]"
        >
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-0.5">
            <SelectFiltro
              label="Mês"
              value={filtros.mes}
              onChange={(v) => setFiltros((f) => ({ ...f, mes: v }))}
              opcoes={[{ value: '', label: 'Todos os meses' }, ...opcoesMes]}
            />
            <SelectFiltro
              label="Tipo"
              value={filtros.tipo}
              onChange={(v) => setFiltros((f) => ({ ...f, tipo: v }))}
              opcoes={[
                { value: '', label: 'Todos os tipos' },
                ...AGENDA_TIPOS.map((t) => ({ value: t, label: t })),
              ]}
            />
            <SelectFiltro
              label="Modalidade"
              value={filtros.modalidade}
              onChange={(v) => setFiltros((f) => ({ ...f, modalidade: v }))}
              opcoes={[
                { value: '', label: 'Todas as modalidades' },
                ...AGENDA_MODALIDADES.map((m) => ({ value: m, label: m })),
              ]}
            />
            <SelectFiltro
              label="UF"
              value={filtros.uf}
              onChange={(v) => setFiltros((f) => ({ ...f, uf: v }))}
              opcoes={[
                { value: '', label: 'Todas as UFs' },
                ...ufs.map((uf) => ({ value: uf!, label: uf! })),
              ]}
            />
            <Pilula
              ativo={filtros.soGratuitos}
              ariaPressed={filtros.soGratuitos}
              onClick={() => setFiltros((f) => ({ ...f, soGratuitos: !f.soGratuitos }))}
            >
              Só gratuitos
            </Pilula>
            {temFiltro && (
              <button
                type="button"
                onClick={() => setFiltros(FILTROS_INICIAIS)}
                className="shrink-0 whitespace-nowrap text-[12.5px] font-semibold text-[#8A8375] underline hover:text-[#1C1B18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </section>

        {carregando ? (
          <div className="flex items-center justify-center py-16 text-[#5F5A4F]" role="status">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
            Carregando agenda...
          </div>
        ) : erro ? (
          <p className="rounded-[14px] border border-[#E6E0D2] bg-white p-8 text-center text-[#5F5A4F]">
            Não foi possível carregar a agenda agora. Tente novamente em instantes.
          </p>
        ) : grupos.length === 0 ? (
          <p className="rounded-[14px] border border-[#E6E0D2] bg-white p-8 text-center text-[#5F5A4F]">
            {verPassados
              ? 'Nenhum evento passado encontrado com esses filtros.'
              : 'Nenhum evento futuro encontrado com esses filtros.'}
          </p>
        ) : (
          <div className="space-y-8">
            {grupos.map((grupo) => (
              <section key={grupo.chave} aria-label={grupo.cabecalho}>
                <CabecalhoMes texto={grupo.cabecalho} />
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {grupo.eventos.map((ev) => (
                    <EventoCard key={ev.id} evento={ev} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {!carregando && !erro && passados.length > 0 && !verPassados && (
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => {
                setVerPassados(true)
                setFiltros(FILTROS_INICIAIS)
              }}
              className="text-[13px] font-semibold text-[#8A8375] underline hover:text-[#1C1B18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
            >
              Ver eventos passados
            </button>
          </div>
        )}
        {verPassados && (
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => {
                setVerPassados(false)
                setFiltros(FILTROS_INICIAIS)
              }}
              className="text-[13px] font-semibold text-[#8A8375] underline hover:text-[#1C1B18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
            >
              ← Voltar para os próximos eventos
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
