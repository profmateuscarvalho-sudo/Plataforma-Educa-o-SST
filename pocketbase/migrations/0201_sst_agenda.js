// ---------------------------------------------------------------------------
// 0201 — AGENDA SST (calendário de eventos de SST do setor), PASSO 1 backend.
//
// Coleção NOVA "sst_agenda" (NÃO é a coleção "events", que é das lives/aulas):
//   - title (text, obrigatório)
//   - organizer (text)
//   - type (select: Congresso; Feira; Seminário; Workshop; Webinar ou live;
//           Curso; Campanha ou data comemorativa; Outro)
//   - start_date (date, obrigatório)
//   - end_date (date, opcional)
//   - mode (select: Presencial; Online; Híbrido)
//   - city (text)
//   - uf (text, 2 letras)
//   - venue (text — local do evento)
//   - link (url de inscrição/informações)
//   - price (select: Gratuito; Pago)
//   - image (file imagem, opcional)
//   - description (text, até 1000)
//   - featured (bool — NUNCA required: false é valor vazio no PocketBase)
//   - status (select: pendente; publicado; recusado)
//   - submitted_by (relation users, opcional)
//   - contact_email (text)
//
// Regras de acesso:
//   - list/view: QUALQUER visitante lê os publicados OU o próprio usuário lê
//     os seus (status publicado || submitted_by = @request.auth.id || admin)
//   - create: usuário logado cria SUGESTÃO com status pendente e
//     submitted_by = @request.auth.id; admin pode criar qualquer coisa
//   - update/delete: admin (publicar/recusar é tarefa editorial)
//
// Padrão da 0193: cria coleção/campos, salva e SÓ DEPOIS grava as regras que
// citam campos. NENHUM índice (sem CREATE INDEX, sem indexes).
// Em migrações o callback recebe (app) — $app NÃO existe dentro dele.
// Idempotente: se a coleção já existir, completa apenas o que faltar.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    let col = null
    try {
      col = app.findCollectionByNameOrId('sst_agenda')
    } catch (_) {
      col = null
    }

    if (!col) {
      col = new Collection({
        name: 'sst_agenda',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'title',
            type: 'text',
            required: true,
            max: 300,
          },
          {
            name: 'organizer',
            type: 'text',
            max: 200,
          },
          {
            name: 'type',
            type: 'select',
            maxSelect: 1,
            values: [
              'Congresso',
              'Feira',
              'Seminário',
              'Workshop',
              'Webinar ou live',
              'Curso',
              'Campanha ou data comemorativa',
              'Outro',
            ],
          },
          {
            name: 'start_date',
            type: 'date',
            required: true,
          },
          {
            name: 'end_date',
            type: 'date',
          },
          {
            name: 'mode',
            type: 'select',
            maxSelect: 1,
            values: ['Presencial', 'Online', 'Híbrido'],
          },
          {
            name: 'city',
            type: 'text',
            max: 120,
          },
          {
            name: 'uf',
            type: 'text',
            min: 2,
            max: 2,
          },
          {
            name: 'venue',
            type: 'text',
            max: 300,
          },
          {
            name: 'link',
            type: 'url',
          },
          {
            name: 'price',
            type: 'select',
            maxSelect: 1,
            values: ['Gratuito', 'Pago'],
          },
          {
            name: 'image',
            type: 'file',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          },
          {
            name: 'description',
            type: 'text',
            max: 1000,
          },
          {
            name: 'featured',
            type: 'bool',
          },
          {
            name: 'status',
            type: 'select',
            maxSelect: 1,
            values: ['pendente', 'publicado', 'recusado'],
          },
          {
            name: 'submitted_by',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
            cascadeDelete: false,
          },
          {
            name: 'contact_email',
            type: 'text',
            max: 200,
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
      console.log('[0201] coleção sst_agenda criada e salva')
    } else {
      // Já existe: completa apenas campos faltantes (construtores tipados).
      let mudou = false

      if (!col.fields.getByName('title')) {
        col.fields.add(new TextField({ name: 'title', required: true, max: 300 }))
        mudou = true
      }
      if (!col.fields.getByName('organizer')) {
        col.fields.add(new TextField({ name: 'organizer', max: 200 }))
        mudou = true
      }
      if (!col.fields.getByName('type')) {
        col.fields.add(
          new SelectField({
            name: 'type',
            maxSelect: 1,
            values: [
              'Congresso',
              'Feira',
              'Seminário',
              'Workshop',
              'Webinar ou live',
              'Curso',
              'Campanha ou data comemorativa',
              'Outro',
            ],
          }),
        )
        mudou = true
      }
      if (!col.fields.getByName('start_date')) {
        col.fields.add(new DateField({ name: 'start_date', required: true }))
        mudou = true
      }
      if (!col.fields.getByName('end_date')) {
        col.fields.add(new DateField({ name: 'end_date' }))
        mudou = true
      }
      if (!col.fields.getByName('mode')) {
        col.fields.add(
          new SelectField({
            name: 'mode',
            maxSelect: 1,
            values: ['Presencial', 'Online', 'Híbrido'],
          }),
        )
        mudou = true
      }
      if (!col.fields.getByName('city')) {
        col.fields.add(new TextField({ name: 'city', max: 120 }))
        mudou = true
      }
      if (!col.fields.getByName('uf')) {
        col.fields.add(new TextField({ name: 'uf', min: 2, max: 2 }))
        mudou = true
      }
      if (!col.fields.getByName('venue')) {
        col.fields.add(new TextField({ name: 'venue', max: 300 }))
        mudou = true
      }
      if (!col.fields.getByName('link')) {
        col.fields.add(new URLField({ name: 'link' }))
        mudou = true
      }
      if (!col.fields.getByName('price')) {
        col.fields.add(
          new SelectField({ name: 'price', maxSelect: 1, values: ['Gratuito', 'Pago'] }),
        )
        mudou = true
      }
      if (!col.fields.getByName('image')) {
        col.fields.add(
          new FileField({
            name: 'image',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          }),
        )
        mudou = true
      }
      if (!col.fields.getByName('description')) {
        col.fields.add(new TextField({ name: 'description', max: 1000 }))
        mudou = true
      }
      if (!col.fields.getByName('featured')) {
        col.fields.add(new BoolField({ name: 'featured' }))
        mudou = true
      }
      if (!col.fields.getByName('status')) {
        col.fields.add(
          new SelectField({
            name: 'status',
            maxSelect: 1,
            values: ['pendente', 'publicado', 'recusado'],
          }),
        )
        mudou = true
      }
      if (!col.fields.getByName('submitted_by')) {
        col.fields.add(
          new RelationField({
            name: 'submitted_by',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
            cascadeDelete: false,
          }),
        )
        mudou = true
      }
      if (!col.fields.getByName('contact_email')) {
        col.fields.add(new TextField({ name: 'contact_email', max: 200 }))
        mudou = true
      }

      if (mudou) {
        app.save(col)
        console.log('[0201] campos faltantes adicionados a sst_agenda')
      }
    }

    // Com TODOS os campos salvos, gravar as regras de acesso.
    // list/view: público lê os publicados; logado lê também os seus; admin tudo.
    // create: logado cria sugestão pendente com submitted_by = ele mesmo;
    //         admin cria qualquer coisa. Garante também que o usuário não
    //         consiga forçar submitted_by de outra pessoa nem outro status.
    // update/delete: admin (publicar/recusar é tarefa editorial).
    const colP = app.findCollectionByNameOrId('sst_agenda')
    colP.listRule =
      '(status = "publicado" || (@request.auth.id != "" && (submitted_by = @request.auth.id || @request.auth.role = "admin")))'
    colP.viewRule =
      '(status = "publicado" || (@request.auth.id != "" && (submitted_by = @request.auth.id || @request.auth.role = "admin")))'
    colP.createRule =
      '@request.auth.id != "" && (@request.auth.role = "admin" || (@request.body.submitted_by = @request.auth.id && @request.body.status:isset = false))'
    colP.updateRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    colP.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'
    app.save(colP)
    console.log('[0201] regras de acesso de sst_agenda salvas')
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('sst_agenda')
      app.delete(col)
    } catch (_) {}
  },
)
