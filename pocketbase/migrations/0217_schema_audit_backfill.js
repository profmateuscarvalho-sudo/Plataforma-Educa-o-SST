// ---------------------------------------------------------------------------
// 0217 — AUDITORIA DE SCHEMA: completa o que as migrações 0180+ pretendiam
// criar mas que não chegaram ao banco ao vivo (5 migrações antigas marcadas
// como aplicadas sem gravar campos — try/catch não detectava campo ausente,
// pois fields.getByName() retorna null em vez de lançar).
//
// SÓ ADICIONA o que falta (idempotente, checagem por truthiness — padrão
// 0193/0216). NÃO apaga, NÃO renomeia, NÃO muda tipo, NÃO mexe em dados,
// NÃO cria índices. Verificado ao vivo em 2026-12:
//   users, payments, coupons, vouchers, voucher_redemptions,
//   partner_companies, column_articles, sst_agenda, courses,
//   magazine_submissions, authors e email_logs estão COMPLETOS — não tocados.
// O que faltava:
//   (1) articles: columnist (relation users), resumo (text),
//       columnist_observations (text) — 0186
//   (2) columnist_terms: campos texto (editor), versao (text), ativo (bool)
//       + regras — 0186 (coleção existia vazia)
//   (3) columnist_acceptances: campos user, versao, data, ip + regras — 0186
//       (coleção existia vazia, só com deleteRule)
//   (4) columnist_term: coleção registro único com term_pdf + regras — 0194
// JSVM: parâmetro app no callback (NUNCA $app); declarações top-level não
// são visíveis dentro dos callbacks — lógica inline.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    // ---------- (1) articles: campos do fluxo colunista (0186) ----------
    var art = app.findCollectionByNameOrId('articles')
    var mudouArt = false

    if (!art.fields.getByName('columnist')) {
      art.fields.add(
        new RelationField({
          name: 'columnist',
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
          required: false,
        }),
      )
      mudouArt = true
    }
    if (!art.fields.getByName('resumo')) {
      art.fields.add(new TextField({ name: 'resumo', max: 2000 }))
      mudouArt = true
    }
    if (!art.fields.getByName('columnist_observations')) {
      art.fields.add(new TextField({ name: 'columnist_observations', max: 4000 }))
      mudouArt = true
    }
    // status: garantir os valores novos preservando os existentes (padrão 0186)
    var statusField = art.fields.getByName('status')
    if (statusField) {
      var vals = statusField.values || []
      var novosStatus = ['em_revisao', 'ajustes', 'publicado']
      var addStatus = false
      for (var s = 0; s < novosStatus.length; s++) {
        if (vals.indexOf(novosStatus[s]) === -1) {
          vals.push(novosStatus[s])
          addStatus = true
        }
      }
      if (addStatus) {
        statusField.values = vals
        mudouArt = true
      }
    }
    if (mudouArt) {
      app.save(art)
      console.log('[0217] campos do colunista adicionados a articles')
    }

    // ---------- (2) columnist_terms: campos + regras (0186) ----------
    var terms = null
    try {
      terms = app.findCollectionByNameOrId('columnist_terms')
    } catch (_) {
      terms = null
    }
    if (!terms) {
      terms = new Collection({
        type: 'base',
        name: 'columnist_terms',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          new EditorField({ name: 'texto' }),
          new TextField({ name: 'versao', required: true, max: 50 }),
          new BoolField({ name: 'ativo' }),
        ],
      })
      app.save(terms)
      console.log('[0217] coleção columnist_terms criada')
    } else {
      var mudouT = false
      if (!terms.fields.getByName('texto')) {
        terms.fields.add(new EditorField({ name: 'texto' }))
        mudouT = true
      }
      if (!terms.fields.getByName('versao')) {
        terms.fields.add(new TextField({ name: 'versao', required: true, max: 50 }))
        mudouT = true
      }
      if (!terms.fields.getByName('ativo')) {
        terms.fields.add(new BoolField({ name: 'ativo' }))
        mudouT = true
      }
      if (mudouT) {
        app.save(terms)
        console.log('[0217] campos faltantes adicionados a columnist_terms')
      }
    }
    // regras: leitura para qualquer autenticado; escrita null (só superuser)
    var termsP = app.findCollectionByNameOrId('columnist_terms')
    termsP.listRule = '@request.auth.id != ""'
    termsP.viewRule = '@request.auth.id != ""'
    termsP.createRule = null
    termsP.updateRule = null
    termsP.deleteRule = null
    app.save(termsP)

    // ---------- (3) columnist_acceptances: campos + regras (0186) ----------
    var accepts = null
    try {
      accepts = app.findCollectionByNameOrId('columnist_acceptances')
    } catch (_) {
      accepts = null
    }
    if (!accepts) {
      accepts = new Collection({
        type: 'base',
        name: 'columnist_acceptances',
        listRule:
          '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")',
        viewRule:
          '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")',
        createRule:
          '@request.auth.id != "" && user = @request.auth.id && @request.body.user = @request.auth.id',
        updateRule: '@request.auth.id != "" && @request.auth.role = "admin"',
        deleteRule: '@request.auth.id != "" && @request.auth.role = "admin"',
        fields: [
          new RelationField({
            name: 'user',
            collectionId: '_pb_users_auth_',
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
          new TextField({ name: 'versao', required: true, max: 50 }),
          new DateField({ name: 'data' }),
          new TextField({ name: 'ip', max: 64 }),
        ],
      })
      app.save(accepts)
      console.log('[0217] coleção columnist_acceptances criada')
    } else {
      var mudouA = false
      if (!accepts.fields.getByName('user')) {
        accepts.fields.add(
          new RelationField({
            name: 'user',
            collectionId: '_pb_users_auth_',
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
        )
        mudouA = true
      }
      if (!accepts.fields.getByName('versao')) {
        accepts.fields.add(new TextField({ name: 'versao', required: true, max: 50 }))
        mudouA = true
      }
      if (!accepts.fields.getByName('data')) {
        accepts.fields.add(new DateField({ name: 'data' }))
        mudouA = true
      }
      if (!accepts.fields.getByName('ip')) {
        accepts.fields.add(new TextField({ name: 'ip', max: 64 }))
        mudouA = true
      }
      if (mudouA) {
        app.save(accepts)
        console.log('[0217] campos faltantes adicionados a columnist_acceptances')
      }
    }
    // regras: usuário vê/cria só os seus; admin tudo (padrão 0186)
    var accP = app.findCollectionByNameOrId('columnist_acceptances')
    accP.listRule =
      '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")'
    accP.viewRule =
      '@request.auth.id != "" && (user = @request.auth.id || @request.auth.role = "admin")'
    accP.createRule =
      '@request.auth.id != "" && user = @request.auth.id && @request.body.user = @request.auth.id'
    accP.updateRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    accP.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    app.save(accP)

    // ---------- (4) columnist_term: registro único com term_pdf (0194) ----------
    var term = null
    try {
      term = app.findCollectionByNameOrId('columnist_term')
    } catch (_) {
      term = null
    }
    if (!term) {
      term = new Collection({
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
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(term)
      console.log('[0217] coleção columnist_term criada')
    } else if (!term.fields.getByName('term_pdf')) {
      term.fields.add(
        new FileField({
          name: 'term_pdf',
          maxSelect: 1,
          maxSize: 20971520,
          mimeTypes: ['application/pdf'],
        }),
      )
      app.save(term)
      console.log('[0217] campo term_pdf adicionado a columnist_term')
    }
    // regras: leitura autenticada; escrita admin (padrão 0194)
    var termP = app.findCollectionByNameOrId('columnist_term')
    termP.listRule = '@request.auth.id != ""'
    termP.viewRule = '@request.auth.id != ""'
    termP.createRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    termP.updateRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    termP.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    app.save(termP)
    console.log('[0217] auditoria de schema concluída')
  },
  (app) => {
    // down: apenas desfaz o que ESTA migração criou de novo (coleções que não
    // existiam). Campos adicionados a coleções pré-existentes não são removidos
    // aqui para nunca apagar dados reais.
    try {
      var t = app.findCollectionByNameOrId('columnist_terms')
      if (t.fields.getByName('texto') && t.fields.getByName('versao')) {
        // existia antes? não há como saber com segurança — não apaga
      }
    } catch (_) {}
  },
)
