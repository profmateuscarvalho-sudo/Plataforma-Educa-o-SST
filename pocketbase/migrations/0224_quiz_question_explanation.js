// ---------------------------------------------------------------------------
// 0224 — quiz de curso: campo "explanation" (comentário da resposta) em
// quiz_questions + backfill idempotente das 10 perguntas do quiz
// "Avaliação do Curso" (curso "Mudança de cultura de segurança nas
// organizações"), localizando cada uma pelo INÍCIO do texto.
//
// APENAS ADITIVA: cria o campo se não existir (checagem por truthiness,
// padrão da 0096); NÃO apaga nem recria perguntas, quizzes, tentativas ou
// notas. Grava explanation SÓ em pergunta sem comentário (idempotente) e
// NÃO mexe em textos, opções ou respostas corretas. Sem índices.
// ---------------------------------------------------------------------------

var COMENTARIOS = [
  {
    inicio: 'Uma empresa tem DDS',
    explanation: 'Ferramentas não trabalham sozinhas: pessoas e liderança determinam o resultado.',
  },
  {
    inicio: 'No caso Alcoa',
    explanation:
      'O mercado reagiu com desconfiança, mas o foco em zero lesões reorganizou toda a empresa.',
  },
  {
    inicio: 'Por que o curso recomenda',
    explanation:
      'A pirâmide tradicional subestima o que mata. É preciso medir o que mata, não só o que afasta.',
  },
  {
    inicio: 'Na Curva de Bradley',
    explanation: 'A evolução vai da reação aos acidentes até o cuidado compartilhado entre todos.',
  },
  {
    inicio: 'Qual situação representa',
    explanation:
      'A exceção vira prática e a prática vira padrão. O risco latente está na distância entre o escrito e o praticado.',
  },
  {
    inicio: 'Qual mudança caracteriza',
    explanation:
      'O erro deixa de ser o fim da investigação e passa a ser o início do aprendizado sobre o sistema.',
  },
  {
    inicio: 'A organização é apresentada',
    explanation:
      'O alinhamento entre o que dizemos, o que recompensamos e o que fazemos gera engajamento.',
  },
  {
    inicio: 'O que tende a acontecer',
    explanation: 'O diagnóstico vem antes do plano.',
  },
  {
    inicio: 'Qual destes é um indicador',
    explanation:
      'Cultura antecipa, processo sustenta e resultado apenas confirma. As demais opções são indicadores de resultado.',
  },
  {
    inicio: 'Na gestão de riscos',
    explanation:
      'A separação de funções e a verificação em campo evitam que o risco crítico fique exposto.',
  },
]

migrate(
  (app) => {
    // 1) Campo explanation (texto opcional) — só se não existir.
    var col = null
    try {
      col = app.findCollectionByNameOrId('quiz_questions')
    } catch (_) {
      col = null
    }
    if (col && !col.fields.getByName('explanation')) {
      col.fields.add(
        new TextField({
          name: 'explanation',
          required: false,
        }),
      )
      app.save(col)
    }

    // 2) Backfill das 10 perguntas — só grava quando o comentário está vazio.
    try {
      var quiz = $app.findFirstRecordByFilter('quizzes', "title = 'Avaliação do Curso'")
      if (quiz) {
        var qs = $app.findRecordsByFilter(
          'quiz_questions',
          "quiz = '" + quiz.id + "'",
          'created',
          500,
          0,
        )
        for (var i = 0; i < qs.length; i++) {
          var q = qs[i]
          var texto = ''
          try {
            texto = String(q.getString('question') || '')
          } catch (_) {
            texto = ''
          }
          var atual = ''
          try {
            atual = String(q.getString('explanation') || '')
          } catch (_) {
            atual = ''
          }
          if (atual.trim() !== '') continue // idempotente: já tem comentário
          if (!texto) continue
          for (var j = 0; j < COMENTARIOS.length; j++) {
            var alvo = COMENTARIOS[j]
            if (texto.indexOf(alvo.inicio) === 0) {
              q.set('explanation', alvo.explanation)
              $app.save(q)
              break
            }
          }
        }
      }
    } catch (_) {}
  },
  (app) => {
    // Down: remove o campo adicionado (não toca em registros).
    try {
      var col2 = app.findCollectionByNameOrId('quiz_questions')
      var campo = col2.fields.getByName('explanation')
      if (campo) {
        col2.fields.removeByName('explanation')
        app.save(col2)
      }
    } catch (_) {}
  },
)
