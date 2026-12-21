// Painel "Empresas Parceiras" (admin) — cliente da rota server-side
//   GET /backend/v1/admin/empresas  (pocketbase/hooks/partner_empresas_rota.js)
// Criação/edição gravam DIRETO na coleção "partner_companies" (regras
// só-admin) — a validação (domínio pessoal recusado, etc.) vive nos hooks.
import pb from '@/lib/pocketbase/client'

export type PlanTier = 'prata' | 'ouro'

export interface EmpresaFuncionario {
  id: string
  name: string
  email: string
  registered_at: string
  last_access: string
}

export interface EmpresaItem {
  id: string
  name: string
  domains: string
  plan_tier: string
  contract_end_date: string
  seats: number
  active: boolean
  notes: string
  created: string
  seats_used: number
  seats_unlimited: boolean
  active_employees: number
  employees: EmpresaFuncionario[]
}

export interface EmpresaFormValues {
  name: string
  domains: string[] // domínios sem @, minúsculos ("senacsp.edu.br")
  plan_tier: PlanTier
  contract_end_date: string // '' ou AAAA-MM-DD
  seats: number // 0 = ilimitado
  active: boolean
  notes: string
}

/** "SenacSP.edu.br " → "senacsp.edu.br"; aceita com @ e descarta lixo. */
export function normalizarDominio(raw: string): string {
  let d = raw.trim().toLowerCase()
  d = d.replace(/^@+/, '')
  d = d.replace(/^https?:\/\//, '')
  d = d.replace(/^www\./, '')
  d = d.split('/')[0]
  if (!d || !d.includes('.') || /\s/.test(d)) return ''
  return d
}

/** Junta a lista de domínios no formato da coluna (vírgula, sem @). */
export function juntarDominios(dominios: string[]): string {
  const limpos = dominios.map(normalizarDominio).filter(Boolean)
  return Array.from(new Set(limpos)).join(',')
}

export async function getEmpresas(): Promise<EmpresaItem[]> {
  const res = await pb.send<{ items: EmpresaItem[] }>('/backend/v1/admin/empresas', {
    method: 'GET',
  })
  return res.items || []
}

function erroMsg(err: unknown, fallback: string): string {
  const anyErr = err as { response?: { message?: string }; message?: string }
  return anyErr?.response?.message || anyErr?.message || fallback
}

export async function criarEmpresa(v: EmpresaFormValues): Promise<EmpresaItem> {
  try {
    const rec = await pb.collection('partner_companies').create({
      name: v.name.trim(),
      domains: juntarDominios(v.domains),
      plan_tier: v.plan_tier,
      contract_end_date: v.contract_end_date,
      seats: v.seats,
      active: v.active,
      notes: v.notes,
    })
    return rec as unknown as EmpresaItem
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao criar a empresa.'))
  }
}

export async function salvarEmpresa(id: string, v: EmpresaFormValues): Promise<void> {
  try {
    await pb.collection('partner_companies').update(id, {
      name: v.name.trim(),
      domains: juntarDominios(v.domains),
      plan_tier: v.plan_tier,
      contract_end_date: v.contract_end_date,
      seats: v.seats,
      active: v.active,
      notes: v.notes,
    })
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao salvar a empresa.'))
  }
}

export async function alternarEmpresa(item: EmpresaItem): Promise<void> {
  try {
    await pb.collection('partner_companies').update(item.id, { active: !item.active })
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao alterar a empresa.'))
  }
}
