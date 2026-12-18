// Saudação do topo do Hub (v2, com tema): data por extenso em maiúsculas
// pequenas (cor do tema), "Bom dia/Boa tarde/Boa noite, {primeiro nome}." em
// Playfair Display (titulo do tema), linha de validade do plano (texto) e até
// 3 PÍLULAS translúcidas com números reais vindos de useHubData — sem dado,
// a pílula não existe. Cores vindas do objeto de tema (verde/aurora/escuro).
import { useMemo } from 'react'
import { formatLocalDate } from '@/lib/date-utils'
import type { HubTheme } from '@/components/hub/hub-themes'

export interface HubMiniStat {
  valor: string
  rotulo: string
}

interface HubGreetingProps {
  nome: string
  plano: string
  validade?: string | null
  numeros: HubMiniStat[]
  tema: HubTheme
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

export function HubGreeting({ nome, plano, validade, numeros, tema }: HubGreetingProps) {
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
      <p
        className="text-[11px] font-bold uppercase tracking-[0.14em] transition-colors duration-300"
        style={{ color: tema.data }}
      >
        {dataExtenso}
      </p>

      <h1
        className="mt-3 text-[32px] font-bold leading-[1.08] tracking-tight transition-colors duration-300 sm:text-[42px] md:text-[52px]"
        style={{ fontFamily: "'Playfair Display', Georgia, serif", color: tema.titulo }}
      >
        {saudacao}, {primeiroNome}.
      </h1>

      {validade && (
        <p
          className="mt-2.5 text-[15px] transition-colors duration-300"
          style={{ color: tema.texto }}
        >
          Seu acesso {plano} vai até{' '}
          <strong className="font-semibold" style={{ color: tema.titulo }}>
            {formatLocalDate(validade)}
          </strong>
          .
        </p>
      )}

      {numeros.length > 0 && (
        <ul className="mt-6 flex flex-wrap gap-2.5" aria-label="Resumo dos seus números">
          {numeros.map((n) => (
            <li
              key={n.rotulo}
              className="inline-flex items-baseline gap-1.5 rounded-full border px-3.5 py-1.5 text-xs transition-colors duration-300"
              style={{ borderColor: tema.vidroBorda, background: tema.vidroFundo }}
            >
              <span className="text-sm font-bold leading-none" style={{ color: tema.titulo }}>
                {n.valor}
              </span>
              <span className="leading-none" style={{ color: tema.texto }}>
                {n.rotulo}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
