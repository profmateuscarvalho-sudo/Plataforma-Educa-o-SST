// ---------------------------------------------------------------------------
// 0196 — COLUNISTA PASSO 4A: campos do colunista em users.
// As migrações 0186/0187 estão marcadas como aplicadas, mas o banco ao vivo
// NÃO tem os campos (columnist, column_name, columnist_terms_accepted_at) —
// esta migração os garante de forma idempotente. NENHUM índice é criado.
// JSVM: parâmetro app no callback (NUNCA $app dentro de migrate).
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    function temCampo(col, nome) {
      try {
        col.fields.getByName(nome)
        return true
      } catch (_) {
        return false
      }
    }

    var u = app.findCollectionByNameOrId('users')
    var mudou = false
    if (!temCampo(u, 'columnist')) {
      u.fields.add(new BoolField({ name: 'columnist' }))
      mudou = true
    }
    if (!temCampo(u, 'column_name')) {
      u.fields.add(new TextField({ name: 'column_name', max: 200 }))
      mudou = true
    }
    if (!temCampo(u, 'columnist_terms_accepted_at')) {
      u.fields.add(new DateField({ name: 'columnist_terms_accepted_at' }))
      mudou = true
    }
    if (mudou) {
      app.save(u)
      console.log('[0196] campos do colunista garantidos em users')
    }
  },
  (app) => {
    try {
      var u2 = app.findCollectionByNameOrId('users')
      try {
        u2.fields.removeByName('columnist_terms_accepted_at')
      } catch (_) {}
      try {
        u2.fields.removeByName('column_name')
      } catch (_) {}
      try {
        u2.fields.removeByName('columnist')
      } catch (_) {}
      app.save(u2)
    } catch (_) {}
  },
)
