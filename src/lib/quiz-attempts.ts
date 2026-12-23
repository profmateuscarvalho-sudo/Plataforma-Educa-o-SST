import pb from '@/lib/pocketbase/client'

/**
 * Tentativa de avaliação (quiz de curso) — coleção quiz_attempts.
 *
 * Regras da coleção: o usuário cria e lê SOMENTE as suas tentativas
 * (user = auth id). A gravação é silenciosa por design: se falhar, o
 * resultado do quiz continua sendo mostrado e nada trava a tela — o
 * certificado pode reavaliar a aptidão depois, quando houver rede.
 *
 * Payload: { user, quiz, score, total }.
 */
export const createQuizAttempt = async (
  quizId: string,
  score: number,
  total: number,
  userId?: string,
): Promise<void> => {
  const authUser = pb.authStore.record
  const uid = userId || authUser?.id
  if (!uid || !quizId || total <= 0) return
  try {
    await pb.collection('quiz_attempts').create({
      user: uid,
      quiz: quizId,
      score: Math.max(0, Math.round(score)),
      total: Math.max(0, Math.round(total)),
    })
  } catch {
    // silencioso: falha na tentativa não trava a tela nem exibe toast
  }
}
