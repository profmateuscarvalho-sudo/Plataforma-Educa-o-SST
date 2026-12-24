// ---------------------------------------------------------------------------
// 0232 — CERTIFICADO emitido pelo ADMIN em nome do aluno (rodada 1, backend).
//
// Na coleção certificates:
//   issued_by  (relation users, opcional) — admin que emitiu em nome do aluno
//   admin_note (text, opcional)           — observação da emissão manual
//
// Padrões obrigatórios (0216/0217/0230): idempotente por truthiness
// (fields.getByName() retorna null), parâmetro `app` (NUNCA $app),
// SEM índices.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    var ct = app.findCollectionByNameOrId('certificates')
    var mudou = false

    if (!ct.fields.getByName('issued_by')) {
      ct.fields.add(
        new RelationField({
          name: 'issued_by',
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
        }),
      )
      mudou = true
    }
    if (!ct.fields.getByName('admin_note')) {
      ct.fields.add(new TextField({ name: 'admin_note', max: 1000 }))
      mudou = true
    }
    if (mudou) {
      app.save(ct)
      console.log('[0232] certificates ganhou issued_by e admin_note')
    }
  },
  (app) => {
    try {
      var ct = app.findCollectionByNameOrId('certificates')
      var mudou = false
      if (ct.fields.getByName('issued_by')) {
        ct.fields.removeByName('issued_by')
        mudou = true
      }
      if (ct.fields.getByName('admin_note')) {
        ct.fields.removeByName('admin_note')
        mudou = true
      }
      if (mudou) app.save(ct)
    } catch (_) {}
  },
)
