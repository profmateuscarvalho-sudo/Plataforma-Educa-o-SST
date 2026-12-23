// ---------------------------------------------------------------------------
// 0230 — CERTIFICADO DO CURSO, Passo 1 (só backend).
//
// Coleções:
//   quiz_attempts: user (rel users), quiz (rel quizzes), score, total, created.
//     Regras: usuário lê/cria só as suas; admin tudo. Update/delete só admin.
//   certificates: user (rel users), course (rel courses), code (texto curto
//     único — unicidade checada em memória pela rota), student_name, cpf,
//     workload, course_title, instructors_names, issued_at.
//     Regras: dono lê os seus; admin tudo; criação só pela rota emitir.
//   instructors ganha signature (arquivo de imagem, opcional).
//   certificate_settings: registro único — admin escreve, leitura autenticada
//     — director_signature (arquivo), director_name (padrão "Mateus
//     Carvalho"), director_title (padrão "Diretor da Educação SST").
//
// Padrões obrigatórios (0216/0217/0220): idempotente por truthiness
// (fields.getByName() retorna null), parâmetro `app` (NUNCA $app),
// Collection SEM .set('indexes') e SEM índices.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    var admin = '@request.auth.id != "" && @request.auth.role = "admin"'
    var regraDono = '@request.auth.id != "" && user = @request.auth.id'
    var regraAutenticado = '@request.auth.id != ""'

    // ============================ quiz_attempts ============================
    var qa = null
    try {
      qa = app.findCollectionByNameOrId('quiz_attempts')
    } catch (_) {
      qa = null
    }
    if (!qa) {
      qa = new Collection({
        type: 'base',
        name: 'quiz_attempts',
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
            collectionId: '_pb_users_auth_',
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'quiz',
            type: 'relation',
            required: true,
            collectionId: app.findCollectionByNameOrId('quizzes').id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'score', type: 'number' },
          { name: 'total', type: 'number' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(qa)
      console.log('[0230] coleção quiz_attempts criada')
    }
    // Idempotência: campos faltantes (coleção vazia criada por apply em lote).
    var qa2 = app.findCollectionByNameOrId('quiz_attempts')
    var mudouQa = false
    if (!qa2.fields.getByName('user')) {
      qa2.fields.add(
        new RelationField({
          name: 'user',
          collectionId: '_pb_users_auth_',
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
      )
      mudouQa = true
    }
    if (!qa2.fields.getByName('quiz')) {
      qa2.fields.add(
        new RelationField({
          name: 'quiz',
          collectionId: app.findCollectionByNameOrId('quizzes').id,
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
      )
      mudouQa = true
    }
    if (!qa2.fields.getByName('score')) {
      qa2.fields.add(new NumberField({ name: 'score' }))
      mudouQa = true
    }
    if (!qa2.fields.getByName('total')) {
      qa2.fields.add(new NumberField({ name: 'total' }))
      mudouQa = true
    }
    if (mudouQa) {
      app.save(qa2)
      console.log('[0230] campos faltantes adicionados a quiz_attempts')
    }
    // Regras: dono lê/cria as suas; admin tudo; edição/exclusão só admin.
    var qaR = app.findCollectionByNameOrId('quiz_attempts')
    qaR.listRule = regraDono
    qaR.viewRule = regraDono
    qaR.createRule = regraDono
    qaR.updateRule = admin
    qaR.deleteRule = admin
    app.save(qaR)
    console.log('[0230] regras de quiz_attempts gravadas (dono lê/cria, admin tudo)')

    // ============================ certificates ============================
    var ct = null
    try {
      ct = app.findCollectionByNameOrId('certificates')
    } catch (_) {
      ct = null
    }
    if (!ct) {
      ct = new Collection({
        type: 'base',
        name: 'certificates',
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
            collectionId: '_pb_users_auth_',
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'course',
            type: 'relation',
            required: true,
            collectionId: app.findCollectionByNameOrId('courses').id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'code', type: 'text', required: true, max: 20 },
          { name: 'student_name', type: 'text', required: true, max: 200 },
          { name: 'cpf', type: 'text', max: 20 },
          { name: 'workload', type: 'text', max: 100 },
          { name: 'course_title', type: 'text', required: true, max: 300 },
          { name: 'instructors_names', type: 'text', max: 500 },
          { name: 'issued_at', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(ct)
      console.log('[0230] coleção certificates criada')
    }
    var ct2 = app.findCollectionByNameOrId('certificates')
    var mudouCt = false
    if (!ct2.fields.getByName('user')) {
      ct2.fields.add(
        new RelationField({
          name: 'user',
          collectionId: '_pb_users_auth_',
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
      )
      mudouCt = true
    }
    if (!ct2.fields.getByName('course')) {
      ct2.fields.add(
        new RelationField({
          name: 'course',
          collectionId: app.findCollectionByNameOrId('courses').id,
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
      )
      mudouCt = true
    }
    if (!ct2.fields.getByName('code')) {
      ct2.fields.add(new TextField({ name: 'code', required: true, max: 20 }))
      mudouCt = true
    }
    if (!ct2.fields.getByName('student_name')) {
      ct2.fields.add(new TextField({ name: 'student_name', required: true, max: 200 }))
      mudouCt = true
    }
    if (!ct2.fields.getByName('cpf')) {
      ct2.fields.add(new TextField({ name: 'cpf', max: 20 }))
      mudouCt = true
    }
    if (!ct2.fields.getByName('workload')) {
      ct2.fields.add(new TextField({ name: 'workload', max: 100 }))
      mudouCt = true
    }
    if (!ct2.fields.getByName('course_title')) {
      ct2.fields.add(new TextField({ name: 'course_title', required: true, max: 300 }))
      mudouCt = true
    }
    if (!ct2.fields.getByName('instructors_names')) {
      ct2.fields.add(new TextField({ name: 'instructors_names', max: 500 }))
      mudouCt = true
    }
    if (!ct2.fields.getByName('issued_at')) {
      ct2.fields.add(new DateField({ name: 'issued_at' }))
      mudouCt = true
    }
    if (mudouCt) {
      app.save(ct2)
      console.log('[0230] campos faltantes adicionados a certificates')
    }
    // Regras: dono lê os seus; admin tudo; criação só pela rota emitir.
    var ctR = app.findCollectionByNameOrId('certificates')
    ctR.listRule = regraDono
    ctR.viewRule = regraDono
    ctR.createRule = null
    ctR.updateRule = admin
    ctR.deleteRule = admin
    app.save(ctR)
    console.log('[0230] regras de certificates gravadas (dono lê, criação só pela rota)')

    // ===================== instructors: signature =====================
    var inst = app.findCollectionByNameOrId('instructors')
    if (!inst.fields.getByName('signature')) {
      inst.fields.add(
        new FileField({
          name: 'signature',
          maxSelect: 1,
          maxSize: 5242880,
          mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
        }),
      )
      app.save(inst)
      console.log('[0230] instructors.signature adicionado')
    }

    // ===================== certificate_settings =====================
    var cs = null
    try {
      cs = app.findCollectionByNameOrId('certificate_settings')
    } catch (_) {
      cs = null
    }
    if (!cs) {
      cs = new Collection({
        type: 'base',
        name: 'certificate_settings',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'director_signature',
            type: 'file',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
          },
          { name: 'director_name', type: 'text', max: 200 },
          { name: 'director_title', type: 'text', max: 200 },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(cs)
      console.log('[0230] coleção certificate_settings criada')
    }
    var cs2 = app.findCollectionByNameOrId('certificate_settings')
    var mudouCs = false
    if (!cs2.fields.getByName('director_signature')) {
      cs2.fields.add(
        new FileField({
          name: 'director_signature',
          maxSelect: 1,
          maxSize: 5242880,
          mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
        }),
      )
      mudouCs = true
    }
    if (!cs2.fields.getByName('director_name')) {
      cs2.fields.add(new TextField({ name: 'director_name', max: 200 }))
      mudouCs = true
    }
    if (!cs2.fields.getByName('director_title')) {
      cs2.fields.add(new TextField({ name: 'director_title', max: 200 }))
      mudouCs = true
    }
    if (mudouCs) {
      app.save(cs2)
      console.log('[0230] campos faltantes adicionados a certificate_settings')
    }
    // Regras: admin escreve; leitura autenticada.
    var csR = app.findCollectionByNameOrId('certificate_settings')
    csR.listRule = regraAutenticado
    csR.viewRule = regraAutenticado
    csR.createRule = admin
    csR.updateRule = admin
    csR.deleteRule = admin
    app.save(csR)
    console.log('[0230] regras de certificate_settings gravadas (admin escreve, autenticado lê)')

    // Registro único com os padrões do diretor (idempotente).
    var configExistente = null
    try {
      configExistente = $app.findFirstRecordByFilter('certificate_settings', 'id != ""')
    } catch (_) {
      configExistente = null
    }
    if (!configExistente) {
      var colCs = app.findCollectionByNameOrId('certificate_settings')
      var recCs = new Record(colCs)
      recCs.set('director_name', 'Mateus Carvalho')
      recCs.set('director_title', 'Diretor da Educação SST')
      app.save(recCs)
      console.log('[0230] registro único de certificate_settings criado com padrões')
    } else if (
      String(configExistente.getString('director_name') || '').trim() === '' &&
      String(configExistente.getString('director_title') || '').trim() === ''
    ) {
      configExistente.set('director_name', 'Mateus Carvalho')
      configExistente.set('director_title', 'Diretor da Educação SST')
      app.save(configExistente)
      console.log('[0230] registro existente de certificate_settings recebeu os padrões')
    }

    // ---------- email_logs.email_type ganha "certificate" ----------
    var logsCol = app.findCollectionByNameOrId('email_logs')
    var et = logsCol.fields.getByName('email_type')
    var mudouLogs = false
    if (et && et.values && et.values.indexOf('certificate') === -1) {
      et.values.push('certificate')
      mudouLogs = true
    }
    if (mudouLogs) {
      app.save(logsCol)
      console.log('[0230] email_logs.email_type ganhou certificate')
    }
  },
  (app) => {
    // Down: remove o que a migração criou (padrão 0220).
    try {
      var cs = app.findCollectionByNameOrId('certificate_settings')
      app.delete(cs)
    } catch (_) {}
    try {
      var ct = app.findCollectionByNameOrId('certificates')
      app.delete(ct)
    } catch (_) {}
    try {
      var qa = app.findCollectionByNameOrId('quiz_attempts')
      app.delete(qa)
    } catch (_) {}
    try {
      var logsCol = app.findCollectionByNameOrId('email_logs')
      var et = logsCol.fields.getByName('email_type')
      if (et && et.values) {
        var i = et.values.indexOf('certificate')
        if (i !== -1) {
          et.values.splice(i, 1)
          app.save(logsCol)
        }
      }
    } catch (_) {}
    // instructors.signature e o registro de settings ficam (dados reais).
  },
)
