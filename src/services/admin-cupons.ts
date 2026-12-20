// Painel "Cupons e Vouchers" (admin) — cliente das rotas server-side
//   GET /backend/v1/admin/vouchers  (pocketbase/hooks/vouchers.js)
//   GET /backend/v1/admin/cupons    (pocketbase/hooks/cupons.js)
// Criação/edição/ativação gravam DIRETO nas coleções ("vouchers"/"coupons",
// regras só-admin) — a validação (code MAIÚSCULO, unicidade) vive nos hooks.
import pb from '@/lib/pocketbase/client'

export type PlanTier = 'prata' | 'ouro'

export interface VoucherItem {
  id: string
  code: string
  plan_tier: string
  days: number
  max_uses: number
  expires_at: string
  active: boolean
  note: string
  created: string
  uses: number
  exhausted: boolean
  expired: boolean
  used_by: VoucherUso[]
}

export interface VoucherUso {
  name: string
  email: string
  redeemed_at: string
  /** "acesso até" — preenchido pelo servidor quando disponível. */
  granted_until?: string
}

export interface CupomUso {
  nome: string
  email: string
  data: string
  amount: number
  discount_amount: number
}

export interface CupomItem {
  id: string
  code: string
  discount_type: 'percent' | 'fixed' | string
  discount_value: number
  applies_to: string[]
  max_uses: number
  active: boolean
  expires_at: string
  note: string
  usos_pagos: number
  usos_pendentes_24h: number
  receita_gerada: number
  usos: CupomUso[]
}

export type CupomAplica = 'subscription' | 'magazine' | 'course' | 'mentorship'

/** Códigos sempre em MAIÚSCULAS (regra dos hooks). */
export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase()
}

/** Gera um código tipo PRATA-7K2Q (letras/números maiúsculos, sem ambíguos). */
export function gerarCodigoVoucher(tier: PlanTier): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let suf = ''
  for (let i = 0; i < 4; i++) {
    suf += alfabeto[Math.floor(Math.random() * alfabeto.length)]
  }
  return `${tier.toUpperCase()}-${suf}`
}

/** Formata desconto: "10%" (inteiro) / "7,5%" / "R$ 30" (sem centavos) / "R$ 29,90". */
export function formatarDesconto(tipo: string, valor: number): string {
  if (tipo === 'percent') {
    const v = Number(valor) || 0
    const inteiro = Math.abs(v - Math.round(v)) < 1e-9
    return inteiro ? `${Math.round(v)}%` : `${String(v).replace('.', ',')}%`
  }
  const v = Number(valor) || 0
  const inteiro = Math.abs(v - Math.round(v)) < 1e-9
  return inteiro ? `R$ ${Math.round(v)}` : `R$ ${v.toFixed(2).replace('.', ',')}`
}

export function formatarReceita(v: number): string {
  const n = Number(v) || 0
  return `R$ ${n.toFixed(2).replace('.', ',')}`
}

export async function getVouchers(): Promise<VoucherItem[]> {
  const res = await pb.send<{ items: VoucherItem[] }>('/backend/v1/admin/vouchers', {
    method: 'GET',
  })
  return res.items || []
}

export async function getCupons(): Promise<CupomItem[]> {
  const res = await pb.send<{ cupons: CupomItem[] }>('/backend/v1/admin/cupons', {
    method: 'GET',
  })
  return res.cupons || []
}

export interface VoucherFormValues {
  code: string
  plan_tier: PlanTier
  days: number
  max_uses: number
  expires_at: string // '' ou AAAA-MM-DD
  note: string
  active: boolean
}

export interface CupomFormValues {
  code: string
  discount_type: 'percent' | 'fixed'
  discount_value: number
  applies_to: CupomAplica[]
  max_uses: number
  expires_at: string // '' ou AAAA-MM-DD
  note: string
  active: boolean
}

function erroMsg(err: unknown, fallback: string): string {
  const anyErr = err as { response?: { message?: string }; message?: string }
  return anyErr?.response?.message || anyErr?.message || fallback
}

export async function criarVoucher(v: VoucherFormValues): Promise<VoucherItem> {
  try {
    const rec = await pb.collection('vouchers').create({
      code: normalizeCode(v.code),
      plan_tier: v.plan_tier,
      days: v.days,
      max_uses: v.max_uses,
      expires_at: v.expires_at,
      note: v.note,
      active: v.active,
    })
    return rec as unknown as VoucherItem
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao criar o voucher.'))
  }
}

export async function salvarVoucher(id: string, v: VoucherFormValues): Promise<void> {
  try {
    await pb.collection('vouchers').update(id, {
      code: normalizeCode(v.code),
      plan_tier: v.plan_tier,
      days: v.days,
      max_uses: v.max_uses,
      expires_at: v.expires_at,
      note: v.note,
      active: v.active,
    })
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao salvar o voucher.'))
  }
}

export async function alternarVoucher(item: VoucherItem): Promise<void> {
  try {
    await pb.collection('vouchers').update(item.id, { active: !item.active })
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao alterar o voucher.'))
  }
}

export async function criarCupom(v: CupomFormValues): Promise<CupomItem> {
  try {
    const rec = await pb.collection('coupons').create({
      code: normalizeCode(v.code),
      discount_type: v.discount_type,
      discount_value: v.discount_value,
      applies_to: v.applies_to,
      max_uses: v.max_uses,
      expires_at: v.expires_at,
      note: v.note,
      active: v.active,
    })
    return rec as unknown as CupomItem
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao criar o cupom.'))
  }
}

export async function salvarCupom(id: string, v: CupomFormValues): Promise<void> {
  try {
    await pb.collection('coupons').update(id, {
      code: normalizeCode(v.code),
      discount_type: v.discount_type,
      discount_value: v.discount_value,
      applies_to: v.applies_to,
      max_uses: v.max_uses,
      expires_at: v.expires_at,
      note: v.note,
      active: v.active,
    })
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao salvar o cupom.'))
  }
}

export async function alternarCupom(item: CupomItem): Promise<void> {
  try {
    await pb.collection('coupons').update(item.id, { active: !item.active })
  } catch (err) {
    throw new Error(erroMsg(err, 'Erro ao alterar o cupom.'))
  }
}
