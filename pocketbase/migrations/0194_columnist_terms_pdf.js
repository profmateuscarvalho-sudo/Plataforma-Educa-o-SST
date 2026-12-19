// ---------------------------------------------------------------------------
// 0194 — COLUNISTA PASSO 2: PDF do termo configurável no admin.
//
// app_settings é uma coleção chave/valor (só campos text key/value) e não
// aceita campo de arquivo. O PDF do termo vai então numa coleção própria de
// registro único, "columnist_term" (term_pdf file). Idempotente: cria a
// coleção se faltar, completa o campo se faltar, e grava as regras só DEPOIS
// de salvar os campos (padrão da 0193). NENHUM índice criado. O callback
// migrate(app) usa o parâmetro app — NUNCA $app.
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

    var col = null
    try {
      col = app.findCollectionByNameOrId('columnist_term')
    } catch (_) {
      col = null
    }

    if (!col) {
      col = new Collection({
        name: 'columnist_term',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'term_pdf',
            type: 'file',
            maxSelect: 1,
            maxSize: 20971520,
            mimeTypes: ['application/pdf'],
          },
          {
            name: 'updated',
            type: 'autodate',
            onCreate: true,
            onUpdate: true,
          },
        ],
      })
      app.save(col)
      console.log('[0194] coleção columnist_term criada')
    } else if (!temCampo(col, 'term_pdf')) {
      col.fields.add(
        new FileField({
          name: 'term_pdf',
          maxSelect: 1,
          maxSize: 20971520,
          mimeTypes: ['application/pdf'],
        }),
      )
      app.save(col)
      console.log('[0194] campo term_pdf adicionado a columnist_term')
    }

    // Regras regravadas só depois dos campos existirem.
    var col2 = app.findCollectionByNameOrId('columnist_term')
    var regraAdmin = '@request.auth.id != "" && @request.auth.role = "admin"'
    var regraLeitura = '@request.auth.id != ""'
    col2.listRule = regraLeitura
    col2.viewRule = regraLeitura
    col2.createRule = regraAdmin
    col2.updateRule = regraAdmin
    col2.deleteRule = regraAdmin
    app.save(col2)
    console.log('[0194] regras de columnist_term gravadas (leitura autenticada)')
  },
  (app) => {
    try {
      var col = app.findCollectionByNameOrId('columnist_term')
      app.delete(col)
    } catch (_) {}
  },
)
