// Saudação do Hub: data por extenso pequena (pt-BR), "Bom dia/Boa tarde/Boa
// noite, {primeiro nome}." em Playfair grande, linha de validade do plano
// (contract_end_date com o formatador local do projeto) e até 3 mini-cards
// com números reais vindos de useHubData — sem dado, o mini-card não existe.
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
        .replace(/^\w/, (c) => c.toUpperCase()),
    [agora],
  )
  const saudacao = useMemo(saudacaoAtual, [])
  // Normaliza a caixa: 'MATEUS' ou 'maria' viram 'Mateus'/'Maria'
  const bruto = (nome || 'Aluno').trim().split(/\s+/)[0] || 'Aluno'
  const primeiroNome = bruto.charAt(0).toUpperCase() + bruto.slice(1).toLowerCase()

  return (
    <section aria-label="Saudação e resumo do acesso" className="animate-fade-in">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5F5A4F]">
        {dataExtenso}
      </p>

      <h1 className="mt-1.5 font-serif text-3xl font-bold leading-tight tracking-tight text-[#1C1B18] md:text-[40px]">
        {saudacao}, {primeiroNome}.
      </h1>

      {validade && (
        <p className="mt-2 text-sm text-[#5F5A4F]">
          Seu acesso {plano} vai até{' '}
          <strong className="font-semibold text-[#1C1B18]">{formatLocalDate(validade)}</strong>.
        </p>
      )}

      {numeros.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-3" aria-label="Resumo dos seus números">
          {numeros.map((n) => (
            <li
              key={n.rotulo}
              className="min-w-[104px] rounded-2xl border border-[#E6E0D2] bg-white px-4 py-3 shadow-[0_2px_8px_rgba(30,28,20,0.04)]"
            >
              <span className="block font-serif text-2xl font-bold leading-none text-[#1C1B18]">
                {n.valor}
              </span>
              <span className="mt-1 block text-[11px] font-medium leading-tight text-[#5F5A4F]">
                {n.rotulo}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
