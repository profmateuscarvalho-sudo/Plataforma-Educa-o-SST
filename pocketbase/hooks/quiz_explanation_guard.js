// ---------------------------------------------------------------------------
// quiz_explanation_guard.js — o comentário da resposta (explanation) das
// perguntas de quiz de curso SÓ pode chegar ao aluno depois que ele envia
// o quiz. A correção é feita no cliente (QuizPlayer), então a leitura das
// perguntas pela coleção (list/view para usuários logados) nunca expõe
// explanation: o campo é escondido para todos (inclusive logados) — só
// admin/superuser o recebe (o painel admin lê e edita pela coleção).
// O front (QuizPlayer) busca o comentário por uma rota só DEPOIS de o aluno
// enviar o quiz (ver curriculum.ts / quiz_explanations.js).
//
// Mesmo padrão do access_guard.js: onRecordEnrich, helpers inline (JSVM).
// ---------------------------------------------------------------------------

onRecordEnrich((e) => {
  var rec = e.record
  if (!rec) return e.next()
  var col = ''
  try {
    col = rec.collection().name
  } catch (_) {
    return e.next()
  }
  if (col !== 'quiz_questions') return e.next()

  // admin/superuser: recebem explanation normalmente (painel admin).
  var admin = false
  try {
    if (e.requestInfo && e.requestInfo.hasSuperuserAuth && e.requestInfo.hasSuperuserAuth()) {
      admin = true
    }
  } catch (_) {}
  if (!admin) {
    try {
      var auth = e.requestInfo ? e.requestInfo.auth : null
      if (auth && String(auth.getString('role') || '') === 'admin') admin = true
    } catch (_) {}
  }
  if (!admin) {
    try {
      e.record.hide('explanation')
    } catch (_) {}
  }
  return e.next()
})
