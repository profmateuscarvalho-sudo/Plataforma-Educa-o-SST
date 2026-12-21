// ---------------------------------------------------------------------------
// 0219 — ASSISTENTE DO COLUNISTA, PASSO 1B (só backend, v0.0.580).
//
// (1) Campo submitted_by (relation users, opcional) em column_articles e em
//     articles — registra QUEM enviou (o assistente) quando diferente do
//     autor/colunista. Idempotente, checagem por truthiness (padrão 0217:
//     fields.getByName() retorna null em vez de lançar). NÃO apaga, NÃO
//     renomeia, NÃO muda tipo, NÃO mexe em dados, NÃO cria índices.
//
// (2) Regras de API de column_articles: além do autor (users.columnist) e do
//     admin, o ASSISTENTE ATIVO (vínculo em columnist_assistants com
//     columnist = author && assistant = @request.auth.id && active = true)
//     ganha list/view/create/update — MESMAS restrições de status que o autor
//     já tem (create só "rascunho"; update só "rascunho"/"devolvido").
//     deleteRule fica INTOCADO (só admin — assistente NÃO exclui).
//     Várias referências @collection.columnist_assistants na mesma regra
//     exigem UM registro que satisfaça todas as condições (join único).
//
// JSVM: parâmetro app no callback (NUNCA $app); sem declarações top-level
// visíveis nos callbacks; regras gravadas DEPOIS de salvar os campos.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    // ---------- (1) submitted_by em column_articles e articles ----------
    var alvos = ['column_articles', 'articles']
    for (var i = 0; i < alvos.length; i++) {
      var col = null
      try {
        col = app.findCollectionByNameOrId(alvos[i])
      } catch (_) {
        col = null
      }
      if (!col) continue
      if (!col.fields.getByName('submitted_by')) {
        col.fields.add(
          new RelationField({
            name: 'submitted_by',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
            required: false,
          }),
        )
        app.save(col)
        console.log('[0219] campo submitted_by adicionado a ' + alvos[i])
      }
    }

    // ---------- (2) regras de column_articles com assistente ativo ----------
    var ca = null
    try {
      ca = app.findCollectionByNameOrId('column_articles')
    } catch (_) {
      ca = null
    }
    if (ca) {
      // Join do vínculo ativo sobre o AUTOR do artigo (list/view/update).
      var joinAutor =
        '@collection.columnist_assistants.columnist ?= author && ' +
        '@collection.columnist_assistants.assistant ?= @request.auth.id && ' +
        '@collection.columnist_assistants.active ?= true'
      // Join do vínculo ativo sobre o autor INFORMADO no corpo (create).
      var joinBody =
        '@collection.columnist_assistants.columnist ?= @request.body.author && ' +
        '@collection.columnist_assistants.assistant ?= @request.auth.id && ' +
        '@collection.columnist_assistants.active ?= true'

      ca.listRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id || (' +
        joinAutor +
        '))'
      ca.viewRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id || (' +
        joinAutor +
        '))'
      // Mesma restrição de status do autor: não-admin só cria "rascunho".
      ca.createRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || ((' +
        '@request.body.author = @request.auth.id || (' +
        joinBody +
        ')) && @request.body.status = "rascunho"))'
      // Mesma restrição de status do autor: só edita rascunho/devolvido.
      ca.updateRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || ((' +
        'author = @request.auth.id || (' +
        joinAutor +
        ')) && (status = "rascunho" || status = "devolvido")))'
      // deleteRule INTOCADO — assistente NÃO exclui (só admin).

      app.save(ca)
      console.log('[0219] regras de column_articles atualizadas (assistente ativo)')
    }
  },
  (app) => {
    // Down: restaura as regras anteriores (só autor/admin). O campo
    // submitted_by permanece (sem perda de dados na reversão).
    try {
      var ca = app.findCollectionByNameOrId('column_articles')
      ca.listRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)'
      ca.viewRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)'
      ca.createRule =
        '@request.auth.id != "" && @request.body.author = @request.auth.id && (@request.auth.role = "admin" || @request.body.status = "rascunho")'
      ca.updateRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || (author = @request.auth.id && (status = "rascunho" || status = "devolvido")))'
      app.save(ca)
    } catch (_) {}
  },
)
