// Saudação do topo do Hub (fundo verde v2): data por extenso em maiúsculas
// pequenas #C6E6D4, "Bom dia/Boa tarde/Boa noite, {primeiro nome}." em
// Playfair Display branco, linha de validade do plano em #E3F3EA e até 3
// PÍLULAS translúcidas brancas com números reais vindos de useHubData —
// sem dado, a pílula não existe.
import { useMemo } from 'react'
import { formatLocalDate } from '@/lib/date-utils'

export interface HubMiniStat {
  valor: string
  rotulo: string
}

interface HubGreetingProps {
  nome: string
  plano: string
  validade?: string | null
  numeros: HubMiniStat[]
}

const SAUDACOES = [
  { de: 5, ate: 12, texto: 'Bom dia' },
  { de: 12, ate: 18, texto: 'Boa tarde' },
]

function saudacaoAtual(): string {
  const h = new Date().getHours()
  for (const s of SAUDACOES) if (h >= s.de && h < s.ate) return s.texto
  return 'Boa noite'
}

export function HubGreeting({ nome, plano, validade, numeros }: HubGreetingProps) {
  const agora = useMemo(() => new Date(), [])
  const dataExtenso = useMemo(
    () =>
      agora
        .toLocaleDateString('pt-BR', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
        .toUpperCase(),
    [agora],
  )
  const saudacao = useMemo(saudacaoAtual, [])
  // Normaliza a caixa: 'MATEUS' ou 'maria' viram 'Mateus'/'Maria'
  const bruto = (nome || 'Aluno').trim().split(/\s+/)[0] || 'Aluno'
  const primeiroNome = bruto.charAt(0).toUpperCase() + bruto.slice(1).toLowerCase()

  return (
    <section aria-label="Saudação e resumo do acesso" className="animate-fade-in">
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#C6E6D4]">
        {dataExtenso}
      </p>

      <h1
        className="mt-3 text-[32px] font-bold leading-[1.08] tracking-tight text-white sm:text-[42px] md:text-[52px]"
        style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
      >
        {saudacao}, {primeiroNome}.
      </h1>

      {validade && (
        <p className="mt-2.5 text-[15px] text-[#E3F3EA]">
          Seu acesso {plano} vai até{' '}
          <strong className="font-semibold text-white">{formatLocalDate(validade)}</strong>.
        </p>
      )}

      {numeros.length > 0 && (
        <ul className="mt-6 flex flex-wrap gap-2.5" aria-label="Resumo dos seus números">
          {numeros.map((n) => (
            <li
              key={n.rotulo}
              className="inline-flex items-baseline gap-1.5 rounded-full border border-[rgba(255,255,255,0.28)] bg-[rgba(255,255,255,0.12)] px-3.5 py-1.5 text-xs"
            >
              <span className="text-sm font-bold leading-none text-white">{n.valor}</span>
              <span className="leading-none text-[#E3F3EA]">{n.rotulo}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
