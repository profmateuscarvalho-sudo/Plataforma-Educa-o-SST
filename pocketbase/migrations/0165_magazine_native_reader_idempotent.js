// 0165 — Revista leitor próprio (BLOCO 1a): alinhamento idempotente.
// A 0164 criou magazine_pages / magazine_reads / magazine_clicks e os campos
// novos de magazines. Como migrações aplicadas são imutáveis, esta migração
// NÃO recria nada: reaproveita as coleções existentes, completa o que faltar
// e alinha regras/índices à spec — segura para ser re-aplicada quantas vezes
// o ciclo de deploy/QA rodar.
// Não mexe em fliphtml5_link / embed_code nem nos valores das edições atuais.

migrate(
  (app) => {
    const magazines = app.findCollectionByNameOrId('magazines')

    // ---------- (1) campos novos em magazines: só se faltarem ----------
    if (!magazines.fields.getByName('preview_pages')) {
      magazines.fields.add(new NumberField({ name: 'preview_pages', onlyInt: true, min: 0 }))
    }
    if (!magazines.fields.getByName('page_count')) {
      magazines.fields.add(new NumberField({ name: 'page_count', onlyInt: true, min: 0 }))
    }
    if (!magazines.fields.getByName('page_ratio')) {
      magazines.fields.add(new NumberField({ name: 'page_ratio', min: 0.2, max: 2 }))
    }
    if (!magazines.fields.getByName('toc')) {
      magazines.fields.add(new JSONField({ name: 'toc', maxSize: 2000000 }))
    }
    if (!magazines.fields.getByName('pages_ready')) {
      magazines.fields.add(new BoolField({ name: 'pages_ready' }))
    }
    if (!magazines.fields.getByName('reader_source')) {
      magazines.fields.add(
        new SelectField({
          name: 'reader_source',
          maxSelect: 1,
          values: ['fliphtml5', 'native'],
        }),
      )
    }
    app.save(magazines)

    // backfill tolerante: só preenche o que estiver vazio (nunca altera valores
    // já definidos — todas as edições continuam fliphtml5)
    const existing = app.findRecordsByFilter('magazines', 'id != ""', '', 0, 0)
    let backfilled = 0
    for (const m of existing) {
      let changed = false
      const src = m.get('reader_source')
      if (src === undefined || src === null || src === '') {
        m.set('reader_source', 'fliphtml5')
        changed = true
      }
      if (!m.get('preview_pages')) {
        m.set('preview_pages', 6)
        changed = true
      }
      if (!m.get('page_ratio')) {
        m.set('page_ratio', 0.72)
        changed = true
      }
      if (changed) {
        app.save(m)
        backfilled++
      }
    }
    console.log('[0165] magazines backfill: ' + backfilled + ' edições ajustadas')

    // ---------- (2) magazine_pages ----------
    let magazinePages
    try {
      magazinePages = app.findCollectionByNameOrId('magazine_pages')
    } catch (eByName) {
      magazinePages = null
    }
    if (!magazinePages) {
      magazinePages = new Collection({
        type: 'base',
        name: 'magazine_pages',
        listRule: '@request.auth.role = "admin"',
        viewRule: '@request.auth.role = "admin"',
        createRule: '@request.auth.role = "admin"',
        updateRule: '@request.auth.role = "admin"',
        deleteRule: '@request.auth.role = "admin"',
        fields: [
          new RelationField({
            name: 'magazine',
            collectionId: magazines.id,
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
          new NumberField({ name: 'page_number', required: true, onlyInt: true, min: 1 }),
          new FileField({
            name: 'image',
            required: true,
            maxSelect: 1,
            protected: true,
            maxSize: 3145728,
            mimeTypes: ['image/webp', 'image/jpeg'],
          }),
          new NumberField({ name: 'width' }),
          new NumberField({ name: 'height' }),
          new JSONField({ name: 'links', maxSize: 2000000 }),
        ],
      })
    }
    // campos que faltarem na coleção existente
    if (!magazinePages.fields.getByName('magazine')) {
      magazinePages.fields.add(
        new RelationField({
          name: 'magazine',
          collectionId: magazines.id,
          required: true,
          maxSelect: 1,
          cascadeDelete: true,
        }),
      )
    }
    if (!magazinePages.fields.getByName('page_number')) {
      magazinePages.fields.add(
        new NumberField({ name: 'page_number', required: true, onlyInt: true, min: 1 }),
      )
    }
    if (!magazinePages.fields.getByName('image')) {
      magazinePages.fields.add(
        new FileField({
          name: 'image',
          required: true,
          maxSelect: 1,
          protected: true,
          maxSize: 3145728,
          mimeTypes: ['image/webp', 'image/jpeg'],
        }),
      )
    }
    if (!magazinePages.fields.getByName('width')) {
      magazinePages.fields.add(new NumberField({ name: 'width' }))
    }
    if (!magazinePages.fields.getByName('height')) {
      magazinePages.fields.add(new NumberField({ name: 'height' }))
    }
    if (!magazinePages.fields.getByName('links')) {
      magazinePages.fields.add(new JSONField({ name: 'links', maxSize: 2000000 }))
    }
    // regras: só admin (a rota do leitor vem no Bloco 1b)
    magazinePages.listRule = '@request.auth.role = "admin"'
    magazinePages.viewRule = '@request.auth.role = "admin"'
    magazinePages.createRule = '@request.auth.role = "admin"'
    magazinePages.updateRule = '@request.auth.role = "admin"'
    magazinePages.deleteRule = '@request.auth.role = "admin"'
    app.save(magazinePages)
    try {
      magazinePages.addIndex('idx_magazine_pages_magazine_page', true, 'magazine', 'page_number')
      app.save(magazinePages)
    } catch (eIdx) {
      console.log('[0165] idx magazine_pages via addIndex falhou: ' + eIdx)
    }
    app
      .db()
      .newQuery(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_magazine_pages_magazine_page ON magazine_pages (magazine, page_number)',
      )
      .execute()

    // ---------- (3) magazine_reads ----------
    let magazineReads
    try {
      magazineReads = app.findCollectionByNameOrId('magazine_reads')
    } catch (eByName) {
      magazineReads = null
    }
    if (!magazineReads) {
      magazineReads = new Collection({
        type: 'base',
        name: 'magazine_reads',
        listRule: '@request.auth.role = "admin" || user = @request.auth.id',
        viewRule: '@request.auth.role = "admin" || user = @request.auth.id',
        createRule: '@request.auth.id != "" && user = @request.auth.id',
        updateRule: '@request.auth.id != "" && user = @request.auth.id',
        deleteRule: null,
        fields: [
          new RelationField({
            name: 'user',
            collectionId: '_pb_users_auth_',
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
          new RelationField({
            name: 'magazine',
            collectionId: magazines.id,
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
          new NumberField({ name: 'last_page', onlyInt: true, min: 1 }),
          new JSONField({ name: 'pages_seen', maxSize: 2000000 }),
          new NumberField({ name: 'seconds', onlyInt: true, min: 0 }),
          new BoolField({ name: 'had_access' }),
        ],
      })
    }
    if (!magazineReads.fields.getByName('user')) {
      magazineReads.fields.add(
        new RelationField({
          name: 'user',
          collectionId: '_pb_users_auth_',
          required: true,
          maxSelect: 1,
          cascadeDelete: true,
        }),
      )
    }
    if (!magazineReads.fields.getByName('magazine')) {
      magazineReads.fields.add(
        new RelationField({
          name: 'magazine',
          collectionId: magazines.id,
          required: true,
          maxSelect: 1,
          cascadeDelete: true,
        }),
      )
    }
    if (!magazineReads.fields.getByName('last_page')) {
      magazineReads.fields.add(new NumberField({ name: 'last_page', onlyInt: true, min: 1 }))
    }
    if (!magazineReads.fields.getByName('pages_seen')) {
      magazineReads.fields.add(new JSONField({ name: 'pages_seen', maxSize: 2000000 }))
    }
    if (!magazineReads.fields.getByName('seconds')) {
      magazineReads.fields.add(new NumberField({ name: 'seconds', onlyInt: true, min: 0 }))
    }
    if (!magazineReads.fields.getByName('had_access')) {
      magazineReads.fields.add(new BoolField({ name: 'had_access' }))
    }
    magazineReads.listRule = '@request.auth.role = "admin" || user = @request.auth.id'
    magazineReads.viewRule = '@request.auth.role = "admin" || user = @request.auth.id'
    magazineReads.createRule = '@request.auth.id != "" && user = @request.auth.id'
    magazineReads.updateRule = '@request.auth.id != "" && user = @request.auth.id'
    magazineReads.deleteRule = null
    app.save(magazineReads)
    try {
      magazineReads.addIndex('idx_magazine_reads_user_magazine', true, 'user', 'magazine')
      app.save(magazineReads)
    } catch (eIdx2) {
      console.log('[0165] idx magazine_reads via addIndex falhou: ' + eIdx2)
    }
    app
      .db()
      .newQuery(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_magazine_reads_user_magazine ON magazine_reads (user, magazine)',
      )
      .execute()

    // ---------- (4) magazine_clicks ----------
    let magazineClicks
    try {
      magazineClicks = app.findCollectionByNameOrId('magazine_clicks')
    } catch (eByName) {
      magazineClicks = null
    }
    if (!magazineClicks) {
      magazineClicks = new Collection({
        type: 'base',
        name: 'magazine_clicks',
        listRule: '@request.auth.role = "admin"',
        viewRule: '@request.auth.role = "admin"',
        createRule: '@request.auth.id != "" && user = @request.auth.id',
        updateRule: null,
        deleteRule: null,
        fields: [
          new RelationField({
            name: 'user',
            collectionId: '_pb_users_auth_',
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
          new RelationField({
            name: 'magazine',
            collectionId: magazines.id,
            required: true,
            maxSelect: 1,
            cascadeDelete: true,
          }),
          new NumberField({ name: 'page', required: true, onlyInt: true, min: 1 }),
          new TextField({ name: 'url', required: true, max: 2000 }),
        ],
      })
    }
    if (!magazineClicks.fields.getByName('user')) {
      magazineClicks.fields.add(
        new RelationField({
          name: 'user',
          collectionId: '_pb_users_auth_',
          required: true,
          maxSelect: 1,
          cascadeDelete: true,
        }),
      )
    }
    if (!magazineClicks.fields.getByName('magazine')) {
      magazineClicks.fields.add(
        new RelationField({
          name: 'magazine',
          collectionId: magazines.id,
          required: true,
          maxSelect: 1,
          cascadeDelete: true,
        }),
      )
    }
    if (!magazineClicks.fields.getByName('page')) {
      magazineClicks.fields.add(
        new NumberField({ name: 'page', required: true, onlyInt: true, min: 1 }),
      )
    }
    if (!magazineClicks.fields.getByName('url')) {
      magazineClicks.fields.add(new TextField({ name: 'url', required: true, max: 2000 }))
    }
    magazineClicks.listRule = '@request.auth.role = "admin"'
    magazineClicks.viewRule = '@request.auth.role = "admin"'
    magazineClicks.createRule = '@request.auth.id != "" && user = @request.auth.id'
    magazineClicks.updateRule = null
    magazineClicks.deleteRule = null
    app.save(magazineClicks)
  },
  (app) => {
    // rollback: só derruba o que esta migração criou de fato; tolera já-não-existir
    try {
      app.db().newQuery('DROP INDEX IF EXISTS idx_magazine_pages_magazine_page').execute()
    } catch (e) {}
    try {
      app.db().newQuery('DROP INDEX IF EXISTS idx_magazine_reads_user_magazine').execute()
    } catch (e) {}
  },
)
