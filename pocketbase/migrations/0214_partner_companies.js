// ---------------------------------------------------------------------------
// 0214 — EMPRESAS PARCEIRAS, PASSO 1 (só backend).
//
// Coleção "partner_companies":
//   - name (text, obrigatório)
//   - domains (text — domínios separados por vírgula, guardados minúsculos
//     e SEM @; validação de domínio pessoal fica no hook de create/update)
//   - plan_tier (select: prata | ouro)
//   - contract_end_date (date)
//   - seats (number, 0 = ilimitado)
//   - active (bool — NÃO required: bool required=true rejeita false)
//   - notes (text)
//
// Em users: partner_company (relation → partner_companies, opcional).
//
// Regras da coleção (mesmo padrão de coupons):
//   listRule = viewRule = createRule = updateRule = deleteRule =
//   '@request.auth.id != "" && @request.auth.role = "admin"'
//
// Idempotente (padrão da 0193): se a coleção existir, completa o que faltar;
// campos criados antes das regras (regra que cita campo inexistente falha).
// NENHUM índice criado (sem CREATE INDEX e sem indexes).
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    let col = null
    try {
      col = app.findCollectionByNameOrId('partner_companies')
    } catch (_) {
      col = null
    }

    if (!col) {
      col = new Collection({
        name: 'partner_companies',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'name',
            type: 'text',
            required: true,
            max: 200,
          },
          {
            name: 'domains',
            type: 'text',
            max: 4000,
          },
          {
            name: 'plan_tier',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['prata', 'ouro'],
          },
          {
            name: 'contract_end_date',
            type: 'date',
          },
          {
            name: 'seats',
            type: 'number',
            onlyInt: true,
            min: 0,
          },
          {
            name: 'active',
            type: 'bool',
          },
          {
            name: 'notes',
            type: 'text',
            max: 4000,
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
      console.log('[0214] coleção partner_companies criada')
    } else {
      let mudou = false
      if (!col.fields.getByName('name')) {
        col.fields.add(new TextField({ name: 'name', required: true, max: 200 }))
        mudou = true
      }
      if (!col.fields.getByName('domains')) {
        col.fields.add(new TextField({ name: 'domains', max: 4000 }))
        mudou = true
      }
      if (!col.fields.getByName('plan_tier')) {
        col.fields.add(
          new SelectField({
            name: 'plan_tier',
            required: true,
            maxSelect: 1,
            values: ['prata', 'ouro'],
          }),
        )
        mudou = true
      }
      if (!col.fields.getByName('contract_end_date')) {
        col.fields.add(new DateField({ name: 'contract_end_date' }))
        mudou = true
      }
      if (!col.fields.getByName('seats')) {
        col.fields.add(new NumberField({ name: 'seats', onlyInt: true, min: 0 }))
        mudou = true
      }
      if (!col.fields.getByName('active')) {
        col.fields.add(new BoolField({ name: 'active' }))
        mudou = true
      }
      if (!col.fields.getByName('notes')) {
        col.fields.add(new TextField({ name: 'notes', max: 4000 }))
        mudou = true
      }
      if (mudou) {
        app.save(col)
        console.log('[0214] campos faltantes adicionados a partner_companies')
      }
    }

    // users.partner_company (relation opcional)
    const usersCol = app.findCollectionByNameOrId('users')
    if (!usersCol.fields.getByName('partner_company')) {
      usersCol.fields.add(
        new RelationField({
          name: 'partner_company',
          collectionId: app.findCollectionByNameOrId('partner_companies').id,
          maxSelect: 1,
        }),
      )
      app.save(usersCol)
      console.log('[0214] users.partner_company adicionado')
    }

    // email_logs: tipos novos para os avisos de vagas e de contrato
    const logsCol = app.findCollectionByNameOrId('email_logs')
    const et = logsCol.fields.getByName('email_type')
    let mudouLogs = false
    if (et && et.values && et.values.indexOf('partner_notice') === -1) {
      et.values.push('partner_notice')
      mudouLogs = true
    }
    if (et && et.values && et.values.indexOf('partner_contract') === -1) {
      et.values.push('partner_contract')
      mudouLogs = true
    }
    if (mudouLogs) {
      app.save(logsCol)
      console.log('[0214] email_logs.email_type ganhou partner_notice e partner_contract')
    }

    // 2. Com TODOS os campos salvos, gravar as regras (padrão coupons)
    const colP = app.findCollectionByNameOrId('partner_companies')
    const regra = '@request.auth.id != "" && @request.auth.role = "admin"'
    colP.listRule = regra
    colP.viewRule = regra
    colP.createRule = regra
    colP.updateRule = regra
    colP.deleteRule = regra
    app.save(colP)
    console.log('[0214] regras de acesso de partner_companies salvas')
  },
  (app) => {
    try {
      const usersCol = app.findCollectionByNameOrId('users')
      // (regra do users permanece — não mexemos; só remove o campo)
      try {
        usersCol.fields.removeByName('partner_company')
        app.save(usersCol)
      } catch (_) {}
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('partner_companies')
      app.delete(col)
    } catch (_) {}
  },
)
