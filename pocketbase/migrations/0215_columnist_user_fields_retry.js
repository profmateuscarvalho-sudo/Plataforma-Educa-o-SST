// ---------------------------------------------------------------------------
// 0215 — CORREÇÃO: campos do colunista em users que nunca persistiram.
//
// Sintoma: GET /api/collections/users/records?filter=columnist = true&sort=column_name
// responde 400 "Something went wrong while processing your request." e a aba
// Colunistas de /admin/colunistas fica vazia.
//
// Causa: as migrações 0186/0196/0197/0198 estão marcadas como aplicadas, mas o
// users AO VIVO não tem columnist, column_name nem columnist_terms_accepted_at
// (conferido no schema do banco: o filtro/morrem com campo desconhecido).
// Esta migração recria os três campos de forma idempotente, com o MESMO padrão
// da 0206 (que persistiu com sucesso em courses) e da 0191 (hub_theme em users):
// pega a coleção, checa campo a campo, adiciona os que faltam e salva uma vez.
// JSVM: parâmetro app no callback, NUNCA $app.
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    var u = app.findCollectionByNameOrId('users')

    function temCampo(nome) {
      try {
        u.fields.getByName(nome)
        return true
      } catch (_) {
        return false
      }
    }

    var mudou = false
    if (!temCampo('columnist')) {
      u.fields.add(new BoolField({ name: 'columnist' }))
      mudou = true
    }
    if (!temCampo('column_name')) {
      u.fields.add(new TextField({ name: 'column_name', max: 200 }))
      mudou = true
    }
    if (!temCampo('columnist_terms_accepted_at')) {
      u.fields.add(new DateField({ name: 'columnist_terms_accepted_at' }))
      mudou = true
    }
    if (mudou) {
      app.save(u)
      console.log(
        '[0215] campos columnist/column_name/columnist_terms_accepted_at garantidos em users',
      )
    } else {
      console.log('[0215] campos do colunista já existem em users — nada a fazer')
    }
  },
  (app) => {
    // down: remove só o que esta migração garantiu (se existirem).
    try {
      var u2 = app.findCollectionByNameOrId('users')
      var remove = ['columnist_terms_accepted_at', 'column_name', 'columnist']
      for (var i = 0; i < remove.length; i++) {
        try {
          u2.fields.removeByName(remove[i])
        } catch (_) {}
      }
      app.save(u2)
    } catch (_) {}
  },
)
