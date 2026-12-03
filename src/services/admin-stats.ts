import pb from '@/lib/pocketbase/client'
import { User } from '@/types'
import { SubscriptionPlan } from '@/types'
import { countLeads } from '@/services/leads'
import { getCoursesPaged } from '@/services/courses'

export interface AdminOverviewStats {
  /** Total de usuários com role = 'student' (contagem no servidor). */
  students: number
  /** Total de cursos (totalItems da coleção courses). */
  courses: number
  /** Total de leads capturados (totalItems da coleção leads). */
  leads: number
  /** Usuários com assinatura ATIVA de plano PAGO (Prata/Ouro) e contrato vigente. */
  activeSubscribers: number
  /** Contas gratuitas: alunos sem plano pago (plan_tier free ou vazio). */
  freeAccounts: number
}

// IDs dos planos pagos (price > 0). Hoje são "Prata" e "Ouro" — o plano "Free"
// tem preço 0 e NÃO conta como assinante ativo.
const paidPlanIds = (plans: SubscriptionPlan[]): string[] =>
  plans.filter((p) => (p.price ?? 0) > 0 || (p.price_yearly ?? 0) > 0).map((p) => p.id)

/**
 * Conta usuários com assinatura ativa de plano pago E contract_end_date vigente.
 * O parser de filtros do PocketBase NÃO tem operador "in": qualquer id múltiplo
 * vira uma CADEIA OR de igualdades (mesma convenção dos hooks pb_hooks).
 * Toda contagem é feita no SERVIDOR (perPage=1, só totalItems) — nenhuma lista
 * de assinaturas/usuários é baixada para o navegador.
 */
export async function countActivePaidSubscribers(nowIso: string): Promise<number> {
  const plans = await pb
    .collection('subscription_plans')
    .getFullList<SubscriptionPlan>({ sort: '-created' })
  const ids = paidPlanIds(plans)
  if (ids.length === 0) return 0

  const planFilter = ids.map((id) => `plan = '${id}'`).join(' || ')
  const subs = await pb
    .collection('subscriptions')
    .getFullList<{ user: string }>({ filter: `status = 'active' && (${planFilter})` })

  // Usuários distintos — pode haver mais de uma assinatura ativa por usuário.
  const userIds = Array.from(new Set(subs.map((s) => s.user)))
  if (userIds.length === 0) return 0

  // Só vale se o contrato do usuário ainda estiver vigente (cadeia OR de ids).
  const userFilter = userIds.map((id) => `id = '${id}'`).join(' || ')
  const res = await pb.collection('users').getList<User>(1, 1, {
    filter: `role = 'student' && contract_end_date > "${nowIso}" && (${userFilter})`,
  })
  return res.totalItems
}

/** Conta contas gratuitas: alunos sem plano pago (plan_tier 'free' ou vazio). */
export async function countFreeStudents(): Promise<number> {
  const res = await pb.collection('users').getList<User>(1, 1, {
    filter: "role = 'student' && plan_tier != 'prata' && plan_tier != 'ouro'",
  })
  return res.totalItems
}

// Chave de cada contagem (label dos cards da Visão Geral).
export type OverviewStatKey =
  | 'students'
  | 'courses'
  | 'leads'
  | 'activeSubscribers'
  | 'freeAccounts'

/**
 * Busca TODOS os números da Visão Geral — nunca mais com fallback 0.
 * Em caso de falha de rede/sessão, a promessa REJEITA (o admin vê um erro na
 * tela, não zeros disfarçados de dado real).
 */
export async function getAdminOverviewStats(): Promise<AdminOverviewStats> {
  const nowIso = new Date().toISOString()
  const [students, courses, leads, activeSubscribers, freeAccounts] = await Promise.all([
    // Total de alunos: contagem no servidor (perPage=1, só totalItems).
    pb
      .collection('users')
      .getList<User>(1, 1, { filter: "role = 'student'" })
      .then((r) => r.totalItems),
    // Cursos: totalItems da página (não o objeto paginado inteiro).
    getCoursesPaged(1, 1).then((r) => r.totalItems),
    countLeads(),
    countActivePaidSubscribers(nowIso),
    countFreeStudents(),
  ])
  return { students, courses, leads, activeSubscribers, freeAccounts }
}
