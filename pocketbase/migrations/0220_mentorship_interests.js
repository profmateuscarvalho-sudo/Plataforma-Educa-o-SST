// ---------------------------------------------------------------------------
// 0220 — MÓDULO MENTORIAS, INTERESSE (Passo 1, só backend).
//
// Coleção "mentorship_interests":
//   - mentorship (relation → mentorships, obrigatório)
//   - user (relation → users, opcional — preenchido quando logado)
//   - name / email / whatsapp (text; whatsapp opcional)
//   - notified_at (date — gravado quando o cron avisa sobre horário novo)
//   - created (autodate)
//
// Regras: LEITURA e EDIÇÃO só admin (list/view = regra admin). CRIAÇÃO só
// pela rota pública POST /backend/v1/mentorias/{id}/interesse — o campo
// e-mail é usado para dedupe/anti-spam pela rota, nunca direto na coleção.
// Update/delete também só admin.
//
// Padrões obrigatórios (0216/0217/0218): idempotente com checagem por
// truthiness (fields.getByName() retorna null — a migração 0217 já criou
// coleções vazias no live), parâmetro `app` (NUNCA $app), Collection SEM
// .set('indexes') e SEM índices.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    var col = null
    try {
      col = app.findCollectionByNameOrId('mentorship_interests')
    } catch (_) {
      col = null
    }

    if (!col) {
      // Campos em objetos planos (padrão 0001) e regras null — regras são
      // gravadas DEPOIS, com a coleção já existente (citação de campo de
      // relação em regra no MESMO save dá "unknown field").
      col = new Collection({
        type: 'base',
        name: 'mentorship_interests',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'mentorship',
            type: 'relation',
            required: true,
            collectionId: app.findCollectionByNameOrId('mentorships').id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'user',
            type: 'relation',
            required: false,
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'name', type: 'text', required: true, max: 200 },
          { name: 'email', type: 'email', required: true, max: 254 },
          { name: 'whatsapp', type: 'text', max: 30 },
          { name: 'notified_at', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(col)
      console.log('[0220] coleção mentorship_interests criada')
    }

    // ---------- Campos faltantes (idempotente, padrão 0214) ----------
    var col2 = app.findCollectionByNameOrId('mentorship_interests')
    var mudou = false
    if (!col2.fields.getByName('mentorship')) {
      col2.fields.add(
        new RelationField({
          name: 'mentorship',
          collectionId: app.findCollectionByNameOrId('mentorships').id,
          required: true,
          cascadeDelete: true,
          maxSelect: 1,
        }),
      )
      mudou = true
    }
    if (!col2.fields.getByName('user')) {
      col2.fields.add(
        new RelationField({
          name: 'user',
          collectionId: '_pb_users_auth_',
          required: false,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      mudou = true
    }
    if (!col2.fields.getByName('name')) {
      col2.fields.add(new TextField({ name: 'name', required: true, max: 200 }))
      mudou = true
    }
    if (!col2.fields.getByName('email')) {
      col2.fields.add(new EmailField({ name: 'email', required: true, max: 254 }))
      mudou = true
    }
    if (!col2.fields.getByName('whatsapp')) {
      col2.fields.add(new TextField({ name: 'whatsapp', max: 30 }))
      mudou = true
    }
    if (!col2.fields.getByName('notified_at')) {
      col2.fields.add(new DateField({ name: 'notified_at' }))
      mudou = true
    }
    if (mudou) {
      app.save(col2)
      console.log('[0220] campos faltantes adicionados a mentorship_interests')
    }

    // ---------- Regras: só admin lê/edita (criação só pela rota) ----------
    var colR = app.findCollectionByNameOrId('mentorship_interests')
    var regra = '@request.auth.id != "" && @request.auth.role = "admin"'
    colR.listRule = regra
    colR.viewRule = regra
    colR.createRule = null // sem criação direta — só pela rota do hook
    colR.updateRule = regra
    colR.deleteRule = regra
    app.save(colR)
    console.log('[0220] regras de mentorship_interests gravadas (só admin)')

    // ---------- email_logs.email_type ganha "mentorship_interest" ----------
    var logsCol = app.findCollectionByNameOrId('email_logs')
    var et = logsCol.fields.getByName('email_type')
    var mudouLogs = false
    if (et && et.values && et.values.indexOf('mentorship_interest') === -1) {
      et.values.push('mentorship_interest')
      mudouLogs = true
    }
    if (mudouLogs) {
      app.save(logsCol)
      console.log('[0220] email_logs.email_type ganhou mentorship_interest')
    }
  },
  (app) => {
    try {
      var col = app.findCollectionByNameOrId('mentorship_interests')
      app.delete(col)
    } catch (_) {}
    try {
      var logsCol = app.findCollectionByNameOrId('email_logs')
      var et = logsCol.fields.getByName('email_type')
      if (et && et.values) {
        var i = et.values.indexOf('mentorship_interest')
        if (i !== -1) {
          et.values.splice(i, 1)
          app.save(logsCol)
        }
      }
    } catch (_) {}
  },
)
