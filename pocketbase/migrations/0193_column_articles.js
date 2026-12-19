// ---------------------------------------------------------------------------
// 0193 — ÁREA DO COLUNISTA, PARTE 2B-1 (base + "Meus artigos").
//
// Coleção "column_articles" com campos:
//   - author (relation users, obrigatório)
//   - title (text, obrigatório)
//   - summary (text)
//   - body (editor — texto rico)
//   - cover (file imagem, opcional)
//   - status (select: rascunho, enviado, em_revisao, aprovado, publicado, devolvido)
//   - editor_notes (text)
//   - submitted_at (date)
//   - published_at (date)
//   - edition (text, opcional)
//
// Regras de acesso:
//   - listRule: @request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)
//   - viewRule: @request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)
//   - createRule: @request.auth.id != "" && @request.body.author = @request.auth.id && (@request.auth.role = "admin" || @request.body.status = "rascunho")
//   - updateRule: @request.auth.id != "" && (@request.auth.role = "admin" || (author = @request.auth.id && (status = "rascunho" || status = "devolvido")))
//   - deleteRule: @request.auth.id != "" && @request.auth.role = "admin"
//
// Idempotente: se a coleção já existir, completa apenas o que faltar.
// NENHUM índice criado (sem CREATE INDEX e sem indexes).
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    let col = null
    try {
      col = app.findCollectionByNameOrId('column_articles')
    } catch (_) {
      col = null
    }

    if (!col) {
      // 1. Criar a coleção com plain objects (padrão de new Collection no PocketBase v0.36)
      col = new Collection({
        name: 'column_articles',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'author',
            type: 'relation',
            required: true,
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
            cascadeDelete: true,
          },
          {
            name: 'title',
            type: 'text',
            required: true,
            max: 500,
          },
          {
            name: 'summary',
            type: 'text',
            max: 1000,
          },
          {
            name: 'body',
            type: 'editor',
          },
          {
            name: 'cover',
            type: 'file',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          },
          {
            name: 'status',
            type: 'select',
            maxSelect: 1,
            values: ['rascunho', 'enviado', 'em_revisao', 'aprovado', 'publicado', 'devolvido'],
          },
          {
            name: 'editor_notes',
            type: 'text',
            max: 4000,
          },
          {
            name: 'submitted_at',
            type: 'date',
          },
          {
            name: 'published_at',
            type: 'date',
          },
          {
            name: 'edition',
            type: 'text',
            max: 100,
          },
          {
            name: 'created',
            type: 'autodate',
            onCreate: true,
            onUpdate: false,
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
      console.log('[0193] coleção column_articles criada e salva')
    } else {
      // Se já existir, adiciona usando construtores tipados
      let mudou = false

      if (!col.fields.getByName('author')) {
        col.fields.add(
          new RelationField({
            name: 'author',
            collectionId: '_pb_users_auth_',
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('title')) {
        col.fields.add(
          new TextField({
            name: 'title',
            required: true,
            max: 500,
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('summary')) {
        col.fields.add(
          new TextField({
            name: 'summary',
            max: 1000,
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('body')) {
        col.fields.add(
          new EditorField({
            name: 'body',
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('cover')) {
        col.fields.add(
          new FileField({
            name: 'cover',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('status')) {
        col.fields.add(
          new SelectField({
            name: 'status',
            maxSelect: 1,
            values: ['rascunho', 'enviado', 'em_revisao', 'aprovado', 'publicado', 'devolvido'],
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('editor_notes')) {
        col.fields.add(
          new TextField({
            name: 'editor_notes',
            max: 4000,
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('submitted_at')) {
        col.fields.add(
          new DateField({
            name: 'submitted_at',
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('published_at')) {
        col.fields.add(
          new DateField({
            name: 'published_at',
          }),
        )
        mudou = true
      }

      if (!col.fields.getByName('edition')) {
        col.fields.add(
          new TextField({
            name: 'edition',
            max: 100,
          }),
        )
        mudou = true
      }

      if (mudou) {
        app.save(col)
        console.log('[0193] campos faltantes adicionados a column_articles')
      }
    }

    // 2. Agora com TODOS os campos salvos, gravar as regras de acesso
    const colPersistida = app.findCollectionByNameOrId('column_articles')
    colPersistida.listRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)'
    colPersistida.viewRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || author = @request.auth.id)'
    colPersistida.createRule =
      '@request.auth.id != "" && @request.body.author = @request.auth.id && (@request.auth.role = "admin" || @request.body.status = "rascunho")'
    colPersistida.updateRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || (author = @request.auth.id && (status = "rascunho" || status = "devolvido")))'
    colPersistida.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'

    app.save(colPersistida)
    console.log('[0193] regras de acesso de column_articles salvas com sucesso')
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('column_articles')
      app.delete(col)
    } catch (_) {}
  },
)
