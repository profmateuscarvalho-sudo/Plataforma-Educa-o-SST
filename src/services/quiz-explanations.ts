import pb from '@/lib/pocketbase/client'
import { QuizQuestion } from '@/types'

/**
 * Comentário da resposta das perguntas de um quiz de curso.
 *
 * O campo `explanation` em quiz_questions é escondido pela API para
 * não-admin (pocketbase/hooks/quiz_explanation_guard.js) — o aluno NUNCA o
 * recebe ao listar as perguntas. Esta rota busca os comentários e só pode
 * ser chamada DEPOIS que o aluno envia o quiz (regra do produto): quem
 * decide o momento é o componente (QuizPlayer), que a invoca apenas na
 * correção. Requer usuário logado.
 */
export const getQuizExplanations = async (quizId: string): Promise<Record<string, string>> => {
  const res = await pb.send<{ items: Array<{ id: string; explanation: string }> }>(
    `/backend/v1/quiz-explanations?quiz=${encodeURIComponent(quizId)}`,
    { method: 'GET' },
  )
  const map: Record<string, string> = {}
  for (const item of res?.items || []) {
    map[item.id] = item.explanation || ''
  }
  return map
}

export type { QuizQuestion }
