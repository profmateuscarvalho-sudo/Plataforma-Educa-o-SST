// ---------------------------------------------------------------------------
// quiz_explanations.js — GET /backend/v1/quiz-explanations?quiz={id}
// Entrega o comentário da resposta (explanation) das perguntas de um quiz de
// curso. O QuizPlayer chama esta rota SOMENTE depois que o aluno envia o quiz
// (na correção) — a leitura da coleção quiz_questions nunca expõe explanation
// para não-admin (quiz_explanation_guard.js esconde o campo), e esta rota
// exige usuário logado. Admin/superuser recebe tudo.
//
// Padrão JSVM: helpers inline, sem newQuery com COUNT/SUM.
// ---------------------------------------------------------------------------

routerAdd('GET', '/backend/v1/quiz-explanations', (e) => {
  var auth = null
  try {
    auth = e.auth
  } catch (_) {
    auth = null
  }
  var admin = false
  try {
    if (auth && auth.isSuperuser && auth.isSuperuser()) admin = true
  } catch (_) {}
  if (!admin) {
    try {
      if (auth && String(auth.getString('role') || '') === 'admin') admin = true
    } catch (_) {}
  }
  if (!auth) {
    return e.json(401, { error: 'Faça login para ver a correção.' })
  }

  var quizId = ''
  try {
    quizId = String(e.request.url.query().get('quiz') || '').trim()
  } catch (_) {
    quizId = ''
  }
  if (!quizId) {
    return e.json(400, { error: 'quiz é obrigatório' })
  }

  var items = []
  try {
    var qs = $app.findRecordsByFilter(
      'quiz_questions',
      "quiz = '" + quizId + "'",
      'created',
      500,
      0,
    )
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i]
      var explic = ''
      try {
        explic = String(q.getString('explanation') || '')
      } catch (_) {
        explic = ''
      }
      items.push({ id: String(q.id || ''), explanation: explic })
    }
  } catch (err) {
    return e.json(400, { error: 'Quiz não encontrado.' })
  }

  return e.json(200, { items: items })
})
