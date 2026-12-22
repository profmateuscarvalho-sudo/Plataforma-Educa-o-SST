// ---------------------------------------------------------------------------
// 0228 — backfill do comentário da resposta (explanation) nas 10 perguntas do
// quiz "Avaliação do Curso" (curso "Mudança de cultura de segurança nas
// organizações").
//
// 0225: constante top-level invisível por Hook scoping (no-op silencioso).
// 0226: try/catch externo engoliu o erro "sql: no rows" de findFirstRecordByFilter.
// 0227: correto, mas ficou marcado como aplicado sem executar (apply em lote
//       falhou no meio) — regravado aqui como 0228.
//
// SEM try/catch, dados inline, console.log explícito a cada pergunta processada
// — se algo falhar, a migração quebra alto no apply e o erro aparece nos logs.
//
// Idempotente: localiza cada pergunta pelo INÍCIO do texto e grava explanation
// SÓ se estiver vazio. Não mexe em textos, opções, respostas, tentativas, notas.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    var COMENTARIOS = [
      {
        inicio: 'Uma empresa tem DDS',
        explanation:
          'Ferramentas não trabalham sozinhas: pessoas e liderança determinam o resultado.',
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
        explanation:
          'A evolução vai da reação aos acidentes até o cuidado compartilhado entre todos.',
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
      { inicio: 'O que tende a acontecer', explanation: 'O diagnóstico vem antes do plano.' },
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

    // findFirstRecordByFilter lança "sql: no rows" quando não acha (foi o erro
    // que a 0226 engoliu com o try/catch) — usar findRecordsByFilter, que
    // devolve lista vazia, e iterar sobre TODOS os quizzes com esse título.
    var quizzes = app.findRecordsByFilter(
      'quizzes',
      "title = 'Avaliação do Curso'",
      'created',
      100,
      0,
    )
    console.log('0228: ' + quizzes.length + ' quiz(s) "Avaliação do Curso" encontrados')

    var gravadas = 0
    for (var k = 0; k < quizzes.length; k++) {
      var quiz = quizzes[k]
      console.log('0228: quiz id=' + quiz.id)

      var qs = app.findRecordsByFilter(
        'quiz_questions',
        "quiz = '" + quiz.id + "'",
        'created',
        500,
        0,
      )
      console.log('0228: ' + qs.length + ' perguntas no quiz ' + quiz.id)

      for (var i = 0; i < qs.length; i++) {
        var q = qs[i]
        var texto = String(q.getString('question') || '')
        var atual = String(q.getString('explanation') || '')
        console.log(
          '0228: pergunta[' +
            i +
            '] id=' +
            q.id +
            ' explanation=' +
            (atual ? '(preenchido)' : '(vazio)'),
        )
        if (atual.trim() !== '') continue // idempotente: já tem comentário
        if (!texto) continue
        for (var j = 0; j < COMENTARIOS.length; j++) {
          var alvo = COMENTARIOS[j]
          if (texto.indexOf(alvo.inicio) === 0) {
            q.set('explanation', alvo.explanation)
            app.save(q)
            gravadas++
            console.log('0228: GRAVOU explanation em "' + alvo.inicio + '" (id=' + q.id + ')')
            break
          }
        }
      }
    }
    console.log('0228: fim — ' + gravadas + ' explanations gravados')
  },
  (app) => {
    // Down: não desfaz gravações de dados (a up é idempotente por conteúdo).
    return
  },
)
