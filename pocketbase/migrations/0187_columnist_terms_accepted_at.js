// ---------------------------------------------------------------------------
// 0187 — HUB PARTE 2a (colunista, PRATA): campo que faltou na 0186.
// users.columnist_terms_accepted_at (date, opcional) — quando o colunista
// aceita o termo vigente via POST /backend/v1/columnista/aceitar-termo.
// Idempotente: se o campo já existir (ou no estado pós-0186), não recria.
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
    if (!temCampo(u, 'columnist_terms_accepted_at')) {
      u.fields.add(new DateField({ name: 'columnist_terms_accepted_at' }))
      app.save(u)
      console.log('[0187] users.columnist_terms_accepted_at criado')
    }
  },
  (app) => {
    try {
      var u = app.findCollectionByNameOrId('users')
      try {
        u.fields.removeByName('columnist_terms_accepted_at')
      } catch (_) {}
      app.save(u)
    } catch (_) {}
  },
)
