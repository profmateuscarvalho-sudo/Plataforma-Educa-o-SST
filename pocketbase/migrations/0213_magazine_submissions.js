// ---------------------------------------------------------------------------
// 0213 — ENVIAR PARA A REVISTA (PASSO 1, só backend).
//
// Coleção "magazine_submissions": causos de SST e artigos enviados pelos
// usuários para a Revista. Campos principais:
//   - user (relation users), type (artigo | causo), title (máx 120)
//   - theme (lista fixa), content (texto, opcional p/ artigo)
//   - audio (causo) · document (artigo) · author_photo (artigo) · images (artigo)
//   - author_display (causo: nome_completo | iniciais | anonimo)
//   - author_role, author_city, terms_accepted (+ terms_accepted_at)
//   - status (recebido | em_analise | aprovado_reserva | selecionado |
//     publicado | nao_selecionado), magazine (relation), published_at
//
// Coleção "submission_reviews": notas internas + checklist do admin.
//   SOMENTE admin lê/escreve (notas nunca chegam ao autor).
//
// Regras de magazine_submissions:
//   - create: usuário logado, criando em seu próprio nome (user = auth)
//   - list/view: o próprio autor OU admin
//   - update/delete: só admin
//
// Idempotente (padrão 0209/0193): cria o que falta, depois regras.
// NENHUM índice (decisão do dono). Os hooks de guarda e e-mail ficam em
// pocketbase/hooks/magazine_submissions_*.js.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    const AUDIO_MIME = [
      'audio/mpeg',
      'audio/mp4',
      'audio/x-m4a',
      'audio/ogg',
      'audio/opus',
      'audio/wav',
      'audio/x-wav',
      'audio/aac',
      'audio/x-aac',
    ]
    const DOC_MIME = [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/pdf',
    ]
    const IMG_MIME = ['image/jpeg', 'image/png']

    const usersId = '_pb_users_auth_'

    // ---------- magazine_submissions ----------
    let sub = null
    try {
      sub = app.findCollectionByNameOrId('magazine_submissions')
    } catch (_) {
      sub = null
    }

    if (!sub) {
      sub = new Collection({
        name: 'magazine_submissions',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'user',
            type: 'relation',
            required: true,
            collectionId: usersId,
            maxSelect: 1,
            cascadeDelete: false,
          },
          {
            name: 'type',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['artigo', 'causo'],
          },
          { name: 'title', type: 'text', required: true, max: 120 },
          {
            name: 'theme',
            type: 'select',
            maxSelect: 1,
            values: [
              'Trabalho em altura',
              'Eletricidade',
              'Máquinas e equipamentos',
              'Trânsito e transporte',
              'Espaço confinado',
              'Produtos químicos',
              'Construção civil',
              'Liderança e comportamento',
              'Treinamento e integração',
              'Quase acidente',
              'Saúde e ergonomia',
              'Causo bem-humorado',
              'Outros',
            ],
          },
          { name: 'content', type: 'text', max: 50000 },
          { name: 'audio', type: 'file', maxSelect: 1, maxSize: 26214400, mimeTypes: AUDIO_MIME },
          { name: 'document', type: 'file', maxSelect: 1, maxSize: 10485760, mimeTypes: DOC_MIME },
          {
            name: 'author_photo',
            type: 'file',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: IMG_MIME,
          },
          { name: 'images', type: 'file', maxSelect: 5, maxSize: 5242880, mimeTypes: IMG_MIME },
          {
            name: 'author_display',
            type: 'select',
            maxSelect: 1,
            values: ['nome_completo', 'iniciais', 'anonimo'],
          },
          { name: 'author_role', type: 'text', max: 200 },
          { name: 'author_city', type: 'text', max: 200 },
          { name: 'terms_accepted', type: 'bool', required: true },
          { name: 'terms_accepted_at', type: 'date' },
          {
            name: 'status',
            type: 'select',
            maxSelect: 1,
            values: [
              'recebido',
              'em_analise',
              'aprovado_reserva',
              'selecionado',
              'publicado',
              'nao_selecionado',
            ],
          },
          {
            name: 'magazine',
            type: 'relation',
            collectionId: app.findCollectionByNameOrId('magazines').id,
            maxSelect: 1,
            cascadeDelete: false,
          },
          { name: 'published_at', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(sub)
      console.log('[0213] coleção magazine_submissions criada')
    } else {
      let mudou = false
      const add = (field) => {
        if (!sub.fields.getByName(field.name)) {
          sub.fields.add(field)
          mudou = true
        }
      }
      add(
        new RelationField({
          name: 'user',
          required: true,
          collectionId: usersId,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
      add(
        new SelectField({
          name: 'type',
          required: true,
          maxSelect: 1,
          values: ['artigo', 'causo'],
        }),
      )
      add(new TextField({ name: 'title', required: true, max: 120 }))
      add(
        new SelectField({
          name: 'theme',
          maxSelect: 1,
          values: [
            'Trabalho em altura',
            'Eletricidade',
            'Máquinas e equipamentos',
            'Trânsito e transporte',
            'Espaço confinado',
            'Produtos químicos',
            'Construção civil',
            'Liderança e comportamento',
            'Treinamento e integração',
            'Quase acidente',
            'Saúde e ergonomia',
            'Causo bem-humorado',
            'Outros',
          ],
        }),
      )
      add(new TextField({ name: 'content', max: 50000 }))
      add(new FileField({ name: 'audio', maxSelect: 1, maxSize: 26214400, mimeTypes: AUDIO_MIME }))
      add(new FileField({ name: 'document', maxSelect: 1, maxSize: 10485760, mimeTypes: DOC_MIME }))
      add(
        new FileField({
          name: 'author_photo',
          maxSelect: 1,
          maxSize: 5242880,
          mimeTypes: IMG_MIME,
        }),
      )
      add(new FileField({ name: 'images', maxSelect: 5, maxSize: 5242880, mimeTypes: IMG_MIME }))
      add(
        new SelectField({
          name: 'author_display',
          maxSelect: 1,
          values: ['nome_completo', 'iniciais', 'anonimo'],
        }),
      )
      add(new TextField({ name: 'author_role', max: 200 }))
      add(new TextField({ name: 'author_city', max: 200 }))
      add(new BoolField({ name: 'terms_accepted', required: true }))
      add(new DateField({ name: 'terms_accepted_at' }))
      add(
        new SelectField({
          name: 'status',
          maxSelect: 1,
          values: [
            'recebido',
            'em_analise',
            'aprovado_reserva',
            'selecionado',
            'publicado',
            'nao_selecionado',
          ],
        }),
      )
      add(
        new RelationField({
          name: 'magazine',
          collectionId: app.findCollectionByNameOrId('magazines').id,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
      add(new DateField({ name: 'published_at' }))
      if (mudou) {
        app.save(sub)
        console.log('[0213] campos faltantes adicionados a magazine_submissions')
      }
    }

    // ---------- submission_reviews ----------
    let rev = null
    try {
      rev = app.findCollectionByNameOrId('submission_reviews')
    } catch (_) {
      rev = null
    }

    if (!rev) {
      rev = new Collection({
        name: 'submission_reviews',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'submission',
            type: 'relation',
            required: true,
            collectionId: app.findCollectionByNameOrId('magazine_submissions').id,
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'notes', type: 'text', max: 20000 },
          { name: 'checklist', type: 'json' },
          {
            name: 'reviewer',
            type: 'relation',
            collectionId: usersId,
            maxSelect: 1,
            cascadeDelete: false,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(rev)
      console.log('[0213] coleção submission_reviews criada')
    } else {
      let mudouR = false
      if (!rev.fields.getByName('submission')) {
        rev.fields.add(
          new RelationField({
            name: 'submission',
            required: true,
            collectionId: app.findCollectionByNameOrId('magazine_submissions').id,
            maxSelect: 1,
            cascadeDelete: true,
          }),
        )
        mudouR = true
      }
      if (!rev.fields.getByName('notes')) {
        rev.fields.add(new TextField({ name: 'notes', max: 20000 }))
        mudouR = true
      }
      if (!rev.fields.getByName('checklist')) {
        rev.fields.add(new JSONField({ name: 'checklist' }))
        mudouR = true
      }
      if (!rev.fields.getByName('reviewer')) {
        rev.fields.add(
          new RelationField({
            name: 'reviewer',
            collectionId: usersId,
            maxSelect: 1,
            cascadeDelete: false,
          }),
        )
        mudouR = true
      }
      if (mudouR) {
        app.save(rev)
        console.log('[0213] campos faltantes adicionados a submission_reviews')
      }
    }

    // ---------- email_logs: novos tipos de e-mail ----------
    const logs = app.findCollectionByNameOrId('email_logs')
    const tipoField = logs.fields.getByName('email_type')
    const novos = ['submission_received', 'submission_status']
    if (tipoField && Array.isArray(tipoField.values)) {
      const faltam = novos.filter((v) => tipoField.values.indexOf(v) === -1)
      if (faltam.length) {
        tipoField.values = tipoField.values.concat(faltam)
        app.save(logs)
        console.log('[0213] tipos de e-mail adicionados a email_logs')
      }
    }

    // ---------- regras ----------
    const s = app.findCollectionByNameOrId('magazine_submissions')
    s.createRule = "@request.auth.id != '' && @request.body.user = @request.auth.id"
    s.listRule = "user = @request.auth.id || @request.auth.role = 'admin'"
    s.viewRule = "user = @request.auth.id || @request.auth.role = 'admin'"
    s.updateRule = "@request.auth.role = 'admin'"
    s.deleteRule = "@request.auth.role = 'admin'"
    app.save(s)

    const r = app.findCollectionByNameOrId('submission_reviews')
    const adminOnly = "@request.auth.role = 'admin'"
    r.listRule = adminOnly
    r.viewRule = adminOnly
    r.createRule = adminOnly
    r.updateRule = adminOnly
    r.deleteRule = adminOnly
    app.save(r)

    console.log('[0213] regras gravadas em magazine_submissions e submission_reviews')
  },
  (app) => {
    try {
      const r = app.findCollectionByNameOrId('submission_reviews')
      app.delete(r)
    } catch (_) {}
    try {
      const s = app.findCollectionByNameOrId('magazine_submissions')
      app.delete(s)
    } catch (_) {}
  },
)
