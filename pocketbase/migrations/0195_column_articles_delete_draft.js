// ---------------------------------------------------------------------------
// 0195 — COLUNISTA PASSO 4A (admin, metade 1).
// 1) users: garante os campos do colunista (idempotente — as 0186/0187 estão
//    marcadas como aplicadas mas o banco ao vivo está SEM eles):
//      - columnist (bool, default false)
//      - column_name (text, opcional)
//      - columnist_terms_accepted_at (date, opcional)
// 2) column_articles: deleteRule passa a permitir o AUTOR excluir o PRÓPRIO
//    artigo enquanto status = rascunho (admin continua podendo tudo). As
//    demais regras ficam como na 0193.
// Idempotente: só cria/grava o que faltar. NENHUM índice (padrão da 0193).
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

    // ---------- (1) users: campos do colunista ----------
    var u = app.findCollectionByNameOrId('users')
    var mudouU = false
    if (!temCampo(u, 'columnist')) {
      u.fields.add(new BoolField({ name: 'columnist' }))
      mudouU = true
    }
    if (!temCampo(u, 'column_name')) {
      u.fields.add(new TextField({ name: 'column_name', max: 200 }))
      mudouU = true
    }
    if (!temCampo(u, 'columnist_terms_accepted_at')) {
      u.fields.add(new DateField({ name: 'columnist_terms_accepted_at' }))
      mudouU = true
    }
    if (mudouU) {
      app.save(u)
      console.log('[0195] campos do colunista garantidos em users')
    }

    // ---------- (2) column_articles: delete do rascunho pelo autor ----------
    var col = app.findCollectionByNameOrId('column_articles')
    var novaDelete =
      '@request.auth.id != "" && (@request.auth.role = "admin" || (author = @request.auth.id && status = "rascunho"))'
    if (col.deleteRule !== novaDelete) {
      col.deleteRule = novaDelete
      app.save(col)
      console.log('[0195] deleteRule de column_articles: autor exclui o próprio rascunho')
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
    try {
      var col2 = app.findCollectionByNameOrId('column_articles')
      col2.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
      app.save(col2)
    } catch (_) {}
  },
)
