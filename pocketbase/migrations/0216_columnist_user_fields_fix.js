// ---------------------------------------------------------------------------
// 0216 — CORREÇÃO REAL: campos do colunista em users que nunca persistiram.
//
// Sintoma: GET /api/collections/users/records?filter=columnist=true&sort=column_name
// responde 400 "Something went wrong while processing your request." e a aba
// Colunistas de /admin/colunistas fica vazia.
//
// Causa: as migrações 0186/0187/0195/0196/0215 estão marcadas como aplicadas,
// mas o users AO VIVO não tem columnist, column_name nem
// columnist_terms_accepted_at. Nesta versão do JSVM, fields.getByName(nome)
// retorna null/undefined para campo inexistente em vez de lançar — o padrão
// try/catch considera o campo "existente" e nunca o adiciona. A 0191
// (hub_theme em users) e a 0193 (column_articles) persistiram porque usam
// checagem de TRUTHINESS. Esta migração usa o mesmo padrão.
// JSVM: parâmetro app no callback, NUNCA $app.
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    var u = app.findCollectionByNameOrId('users')

    var mudou = false
    if (!u.fields.getByName('columnist')) {
      u.fields.add(new BoolField({ name: 'columnist' }))
      mudou = true
    }
    if (!u.fields.getByName('column_name')) {
      u.fields.add(new TextField({ name: 'column_name', max: 200 }))
      mudou = true
    }
    if (!u.fields.getByName('columnist_terms_accepted_at')) {
      u.fields.add(new DateField({ name: 'columnist_terms_accepted_at' }))
      mudou = true
    }
    if (mudou) {
      app.save(u)
      console.log(
        '[0216] campos columnist/column_name/columnist_terms_accepted_at garantidos em users',
      )
    } else {
      console.log('[0216] campos do colunista já existem em users — nada a fazer')
    }
  },
  (app) => {
    // down: remove os três campos se existirem (idempotente).
    try {
      var u2 = app.findCollectionByNameOrId('users')
      ;['columnist_terms_accepted_at', 'column_name', 'columnist'].forEach(function (n) {
        if (u2.fields.getByName(n)) u2.fields.removeByName(n)
      })
      app.save(u2)
    } catch (_) {}
  },
)
