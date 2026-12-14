/// <reference types="../pb_hooks_types.d.ts" />
// 0164 — Revista: leitor próprio (BLOCO 1 — backend).
// Campos novos em magazines + coleções magazine_pages / magazine_reads / magazine_clicks.
// NÃO remove fliphtml5_link / embed_code: leitor atual continua funcionando.

migrate(
  (app) => {
    const magazines = app.findCollectionByNameOrId('magazines')

    // ---------- (1) campos novos em magazines ----------
    // number não tem defaultValue no PocketBase; defaults ficam no backfill abaixo.
    magazines.fields.add(new NumberField({ name: 'preview_pages', onlyInt: true, min: 0 }))
    magazines.fields.add(new NumberField({ name: 'page_count', onlyInt: true, min: 0 }))
    magazines.fields.add(new NumberField({ name: 'page_ratio', min: 0.2, max: 2 }))
    magazines.fields.add(new JSONField({ name: 'toc', maxSize: 2000000 }))
    magazines.fields.add(new BoolField({ name: 'pages_ready' }))
    magazines.fields.add(
      new SelectField({
        name: 'reader_source',
        maxSelect: 1,
        values: ['fliphtml5', 'native'],
      }),
    )
    app.save(magazines)

    // backfill: TODAS as edições atuais = fliphtml5 (nada muda para elas)
    const existing = app.findRecordsByFilter('magazines', 'id != ""', '', 0, 0)
    let backfilled = 0
    for (const m of existing) {
      let changed = false
      if (
        m.get('reader_source') === undefined ||
        m.get('reader_source') === null ||
        m.get('reader_source') === ''
      ) {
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
    console.log(
      '[0164] magazines backfill: ' +
        backfilled +
        ' edições -> fliphtml5/preview_pages=6/page_ratio=0.72',
    )

    // ---------- (2) magazine_pages ----------
    const magazinePages = new Collection({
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
    app.save(magazinePages)
    app
      .db()
      .newQuery(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_magazine_pages_magazine_page ON magazine_pages (magazine, page_number)',
      )
      .execute()

    // ---------- (4) magazine_reads ----------
    app.save(
      new Collection({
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
      }),
    )
    app
      .db()
      .newQuery(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_magazine_reads_user_magazine ON magazine_reads (user, magazine)',
      )
      .execute()

    // ---------- (4) magazine_clicks ----------
    app.save(
      new Collection({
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
      }),
    )
    app
      .db()
      .newQuery(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_magazine_clicks_user_magazine_page ON magazine_clicks (user, magazine, page)',
      )
      .execute()
  },
  (app) => {
    // rollback — só derruba o que esta migração criou
    try {
      app.deleteCollection('magazine_clicks')
    } catch (e) {}
    try {
      app.deleteCollection('magazine_reads')
    } catch (e) {}
    try {
      app.deleteCollection('magazine_pages')
    } catch (e) {}
  },
)
