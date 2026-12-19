// ---------------------------------------------------------------------------
// 0193 — ÁREA DO COLUNISTA, PARTE 2B-1 (base + "Meus artigos").
//
// - Coleção "column_articles": rascunhos do colunista, separada dos "articles"
//   editoriais existentes (o editor de fato vem na próxima parte).
//     author (relation users, obrigatório), title (text), summary (text curto),
//     body (editor — texto rico), cover (file imagem, opcional),
//     status (select: rascunho|enviado|em_revisao|aprovado|publicado|devolvido),
//     editor_notes (text), submitted_at (date), published_at (date),
//     edition (text, opcional).
//   Regras: o autor lê/cria/edita só os PRÓPRIOS registros e só com status
//   rascunho ou devolvido; exclusão só admin; admin faz tudo.
// - columnist_terms.arquivo_pdf (file PDF, opcional) — lugar para o "Termo do
//   colunista (PDF)" nas configurações do admin (a coleção já existe na 0186).
// Idempotente: coleção só nasce se não existir; campo só se faltar.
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

    // ---------- (1) columnist_terms: arquivo_pdf (Termo do colunista, PDF) ----
    try {
      var terms = app.findCollectionByNameOrId('columnist_terms')
      if (!temCampo(terms, 'arquivo_pdf')) {
        terms.fields.add(
          new FileField({
            name: 'arquivo_pdf',
            maxSelect: 1,
            maxSize: 20971520,
            mimeTypes: ['application/pdf'],
          }),
        )
        app.save(terms)
        console.log('[0193] columnist_terms.arquivo_pdf criado')
      }
    } catch (errT) {
      console.error('[0193] columnist_terms: ' + (errT && errT.message ? errT.message : errT))
    }

    // ---------- (2) column_articles ----------
    var jaExiste = false
    try {
      app.findCollectionByNameOrId('column_articles')
      jaExiste = true
      console.log('[0193] column_articles já existe — nada a fazer')
    } catch (_) {
      jaExiste = false
    }
    if (!jaExiste) {
      // PONTO CRÍTICO (causa da falha anterior): criar a coleção e TODOS os
      // campos primeiro, SEM regras; só DEPOIS gravar as regras que citam
      // "author" — a validação de regra acontece no app.save com os campos
      // já persistidos, evitando "unknown field author".
      var col = new Collection({
        type: 'base',
        name: 'column_articles',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          new RelationField({
            name: 'author',
            collectionId: '_pb_users_auth_',
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
          new TextField({ name: 'title', required: true, max: 500 }),
          new TextField({ name: 'summary', max: 500 }),
          new EditorField({ name: 'body' }),
          new FileField({
            name: 'cover',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          }),
          new SelectField({
            name: 'status',
            maxSelect: 1,
            values: ['rascunho', 'enviado', 'em_revisao', 'aprovado', 'publicado', 'devolvido'],
          }),
          new TextField({ name: 'editor_notes', max: 4000 }),
          new DateField({ name: 'submitted_at' }),
          new DateField({ name: 'published_at' }),
          new TextField({ name: 'edition', max: 100 }),
        ],
      })
      app.save(col)
      console.log('[0193] coleção column_articles criada')

      // Índices via SQL com as colunas FÍSICAS da tabela (padrão da 0166):
      // a coluna do campo relation "author" é author_id; text simples vira
      // coluna com o nome do campo. CREATE INDEX com nome de campo de relação
      // falha com "no such column".
      app
        .db()
        .newQuery(
          'CREATE INDEX IF NOT EXISTS idx_column_articles_author ON column_articles (author_id)',
        )
        .execute()
      app
        .db()
        .newQuery(
          'CREATE INDEX IF NOT EXISTS idx_column_articles_status ON column_articles (status)',
        )
        .execute()

      // Regras de acesso — gravadas SÓ DEPOIS da coleção com todos os campos
      // existir (a validação da regra consulta o schema persistido; é isso
      // que falhou na rodada anterior com "unknown field author").
      var comRegras = app.findCollectionByNameOrId('column_articles')
      comRegras.listRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)'
      comRegras.viewRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)'
      // O autor cria só o próprio artigo e só como rascunho ou devolvido.
      comRegras.createRule =
        '@request.auth.id != "" && @request.body.author = @request.auth.id && (@request.auth.role = "admin" || @request.body.status = "rascunho" || @request.body.status = "devolvido")'
      // O autor edita só o próprio artigo e só enquanto rascunho/devolvido.
      comRegras.updateRule =
        '@request.auth.id != "" && (@request.auth.role = "admin" || (author = @request.auth.id && (status = "rascunho" || status = "devolvido")))'
      comRegras.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
      app.save(comRegras)
      console.log('[0193] regras de acesso de column_articles gravadas')
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('column_articles'))
    } catch (_) {}
    try {
      var t2 = app.findCollectionByNameOrId('columnist_terms')
      try {
        t2.fields.removeByName('arquivo_pdf')
      } catch (_) {}
      app.save(t2)
    } catch (_) {}
  },
)
