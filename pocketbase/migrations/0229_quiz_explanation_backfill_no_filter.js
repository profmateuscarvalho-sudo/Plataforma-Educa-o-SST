// ---------------------------------------------------------------------------
// 0229 — backfill do comentário da resposta (explanation) nas 10 perguntas do
// quiz "Avaliação do Curso" — SEM filtro de texto no banco.
//
// Histórico de falhas:
// - 0225: constante top-level invisível por Hook scoping (no-op silencioso).
// - 0226: try/catch externo engoliu o erro de findFirstRecordByFilter.
// - 0227: ficou marcada como aplicada sem executar (apply em lote falhou).
// - 0228: executou sem erro mas gravou nada — filtro com texto ACENTUADO
//         ("title = 'Avaliação do Curso'") não casa dentro do JSVM.
//
// Aqui: nenhuma comparação de texto no banco. Busca TODOS os quizzes e TODAS
// as perguntas (filtro vazio) e casa o prefixo em memória (String.indexOf),
// onde acentos são seguros. SEM try/catch, console.log a cada pergunta.
// Idempotente: grava explanation SÓ se estiver vazio; não mexe em textos,
// opções, respostas, tentativas ou notas.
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

    // Filtro VAZIO: sem comparação de texto no banco (acentos falham no JSVM).
    var quizzes = app.findRecordsByFilter('quizzes', '', 'created', 500, 0)
    console.log('0229: ' + quizzes.length + ' quizzes no total')

    var gravadas = 0
    for (var k = 0; k < quizzes.length; k++) {
      var quiz = quizzes[k]
      var qtitle = ''
      try {
        qtitle = String(quiz.getString('title') || '')
      } catch (_) {
        qtitle = ''
      }
      console.log('0229: quiz id=' + quiz.id + ' title="' + qtitle + '"')

      var qs = app.findRecordsByFilter(
        'quiz_questions',
        "quiz = '" + quiz.id + "'",
        'created',
        500,
        0,
      )
      console.log('0229: ' + qs.length + ' perguntas no quiz ' + quiz.id)

      for (var i = 0; i < qs.length; i++) {
        var q = qs[i]
        var texto = String(q.getString('question') || '')
        var atual = String(q.getString('explanation') || '')
        console.log(
          '0229: pergunta[' +
            i +
            '] id=' +
            q.id +
            ' explanation=' +
            (atual ? '(preenchido)' : '(vazio)') +
            ' texto="' +
            texto.slice(0, 40) +
            '"',
        )
        if (atual.trim() !== '') continue // idempotente: já tem comentário
        if (!texto) continue
        for (var j = 0; j < COMENTARIOS.length; j++) {
          var alvo = COMENTARIOS[j]
          if (texto.indexOf(alvo.inicio) === 0) {
            q.set('explanation', alvo.explanation)
            app.save(q)
            gravadas++
            console.log('0229: GRAVOU explanation em "' + alvo.inicio + '" (id=' + q.id + ')')
            break
          }
        }
      }
    }
    console.log('0229: fim — ' + gravadas + ' explanations gravados')
  },
  (app) => {
    // Down: não desfaz gravações de dados (a up é idempotente por conteúdo).
    return
  },
)
