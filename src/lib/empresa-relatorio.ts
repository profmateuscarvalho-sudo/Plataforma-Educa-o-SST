// Painel "Empresas Parceiras" (admin) — helpers de formatação/CSV do detalhe.
// Usados pelo Sheet de detalhe (EmpresaDetalheSheet): datas dd/mm/aaaa,
// CSV client-side (Blob + download, sem dependência nova) e resumo copiável.
import type { EmpresaItem } from '@/services/admin-empresas'
import { dataCurta } from '@/lib/cupons-ui'

const SITE = 'Educação SST'

/** "2026-03-01 10:00:00.000Z" → "dd/mm/aaaa" (data civil). */
export function dataHoraCurta(valor: string): string {
  const ymd = (valor || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '—'
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}

export function vagasTexto(c: Pick<EmpresaItem, 'seats' | 'seats_used'>): string {
  const total = Number(c.seats) || 0
  const usados = Number(c.seats_used) || 0
  return total > 0 ? `${usados}/${total}` : `${usados}/ilimitado`
}

/** Escapa um valor para CSV (separador ";", aspas duplas). */
function csvCampo(v: string): string {
  const s = String(v ?? '')
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Monta o CSV do relatório da empresa (BOM + ";", padrão dos exports admin). */
export function csvRelatorio(c: EmpresaItem): string {
  const linhas: string[] = []
  linhas.push(['Empresa', c.name].map(csvCampo).join(';'))
  linhas.push(
    ['Contrato até', c.contract_end_date ? dataCurta(c.contract_end_date) : '—']
      .map(csvCampo)
      .join(';'),
  )
  linhas.push(['Vagas usadas/total', vagasTexto(c)].map(csvCampo).join(';'))
  linhas.push('')
  linhas.push(['Nome', 'E-mail', 'Cadastro', 'Último acesso'].map(csvCampo).join(';'))
  for (const f of c.employees || []) {
    linhas.push(
      [f.name, f.email, dataHoraCurta(f.registered_at), dataHoraCurta(f.last_access)]
        .map(csvCampo)
        .join(';'),
    )
  }
  return '\uFEFF' + linhas.join('\r\n')
}

/** Texto do "Copiar resumo": cabeçalho + funcionários, um por linha. */
export function resumoTexto(c: EmpresaItem): string {
  const nomes = (c.employees || []).map((f) => `${f.name || '—'} — ${f.email || '—'}`).join('\n')
  const funcionarios = nomes ? `Funcionários:\n${nomes}` : 'Funcionários: (nenhum)'
  return `Relatório ${SITE} — ${c.name}. Contrato até ${
    c.contract_end_date ? dataCurta(c.contract_end_date) : '—'
  }. Vagas: ${vagasTexto(c)}. ${funcionarios}`
}

/** Gera o Blob e dispara o download do CSV no navegador. */
export function baixarCsv(c: EmpresaItem): void {
  const blob = new Blob([csvRelatorio(c)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `relatorio-${
    c.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'empresa'
  }.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
