// ---------------------------------------------------------------------------
// 0209 — VOUCHERS (PASSO 1, só backend).
//
// Coleção "vouchers": código que dá acesso grátis a um plano por X dias
// (colunistas e convidados). Campos:
//   - code (text, guardado em MAIÚSCULAS)
//   - plan_tier (select: prata | ouro)
//   - days (number, dias de acesso)
//   - max_uses (number, 0 = ilimitado)
//   - expires_at (date, opcional)
//   - active (bool)
//   - note (text, ex.: "Colunistas 2027")
//   - created_by (relation users)
//
// Coleção "voucher_redemptions": um registro por resgate.
//   - voucher (relation vouchers)
//   - user (relation users)
//   - granted_until (date — nova contract_end_date do usuário)
//
// Regras das DUAS coleções: só admin lê/escreve (null = superuser + rotas
// custom com gate de role admin dentro do handler).
//
// Idempotente (padrão da 0193): cria campos, salva, depois grava as regras.
// NENHUM índice — unicidade do code é checada no hook de create/update.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    // ---------- vouchers ----------
    let vouchers = null
    try {
      vouchers = app.findCollectionByNameOrId('vouchers')
    } catch (_) {
      vouchers = null
    }

    if (!vouchers) {
      vouchers = new Collection({
        name: 'vouchers',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'code', type: 'text', required: true, max: 60 },
          {
            name: 'plan_tier',
            type: 'select',
            maxSelect: 1,
            values: ['prata', 'ouro'],
            required: true,
          },
          { name: 'days', type: 'number', required: true, onlyInt: true, min: 1, max: 3650 },
          { name: 'max_uses', type: 'number', onlyInt: true, min: 0 },
          { name: 'expires_at', type: 'date' },
          { name: 'active', type: 'bool' },
          { name: 'note', type: 'text', max: 500 },
          {
            name: 'created_by',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
            cascadeDelete: false,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(vouchers)
      console.log('[0209] coleção vouchers criada')
    } else {
      let mudou = false
      if (!vouchers.fields.getByName('code')) {
        vouchers.fields.add(new TextField({ name: 'code', required: true, max: 60 }))
        mudou = true
      }
      if (!vouchers.fields.getByName('plan_tier')) {
        vouchers.fields.add(
          new SelectField({
            name: 'plan_tier',
            maxSelect: 1,
            values: ['prata', 'ouro'],
            required: true,
          }),
        )
        mudou = true
      }
      if (!vouchers.fields.getByName('days')) {
        vouchers.fields.add(
          new NumberField({ name: 'days', required: true, onlyInt: true, min: 1, max: 3650 }),
        )
        mudou = true
      }
      if (!vouchers.fields.getByName('max_uses')) {
        vouchers.fields.add(new NumberField({ name: 'max_uses', onlyInt: true, min: 0 }))
        mudou = true
      }
      if (!vouchers.fields.getByName('expires_at')) {
        vouchers.fields.add(new DateField({ name: 'expires_at' }))
        mudou = true
      }
      if (!vouchers.fields.getByName('active')) {
        vouchers.fields.add(new BoolField({ name: 'active' }))
        mudou = true
      }
      if (!vouchers.fields.getByName('note')) {
        vouchers.fields.add(new TextField({ name: 'note', max: 500 }))
        mudou = true
      }
      if (!vouchers.fields.getByName('created_by')) {
        vouchers.fields.add(
          new RelationField({
            name: 'created_by',
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
            cascadeDelete: false,
          }),
        )
        mudou = true
      }
      if (mudou) {
        app.save(vouchers)
        console.log('[0209] campos faltantes adicionados a vouchers')
      }
    }

    // ---------- voucher_redemptions ----------
    let reds = null
    try {
      reds = app.findCollectionByNameOrId('voucher_redemptions')
    } catch (_) {
      reds = null
    }

    if (!reds) {
      reds = new Collection({
        name: 'voucher_redemptions',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'voucher',
            type: 'relation',
            required: true,
            collectionId: app.findCollectionByNameOrId('vouchers').id,
            maxSelect: 1,
            cascadeDelete: true,
          },
          {
            name: 'user',
            type: 'relation',
            required: true,
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
            cascadeDelete: true,
          },
          { name: 'granted_until', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(reds)
      console.log('[0209] coleção voucher_redemptions criada')
    } else {
      let mudouR = false
      if (!reds.fields.getByName('voucher')) {
        reds.fields.add(
          new RelationField({
            name: 'voucher',
            required: true,
            collectionId: app.findCollectionByNameOrId('vouchers').id,
            maxSelect: 1,
            cascadeDelete: true,
          }),
        )
        mudouR = true
      }
      if (!reds.fields.getByName('user')) {
        reds.fields.add(
          new RelationField({
            name: 'user',
            required: true,
            collectionId: '_pb_users_auth_',
            maxSelect: 1,
            cascadeDelete: true,
          }),
        )
        mudouR = true
      }
      if (!reds.fields.getByName('granted_until')) {
        reds.fields.add(new DateField({ name: 'granted_until' }))
        mudouR = true
      }
      if (mudouR) {
        app.save(reds)
        console.log('[0209] campos faltantes adicionados a voucher_redemptions')
      }
    }

    // ---------- regras (só admin) ----------
    const v = app.findCollectionByNameOrId('vouchers')
    v.listRule = null
    v.viewRule = null
    v.createRule = null
    v.updateRule = null
    v.deleteRule = null
    app.save(v)

    const r = app.findCollectionByNameOrId('voucher_redemptions')
    r.listRule = null
    r.viewRule = null
    r.createRule = null
    r.updateRule = null
    r.deleteRule = null
    app.save(r)

    console.log('[0209] regras admin-only gravadas em vouchers e voucher_redemptions')
  },
  (app) => {
    try {
      const r = app.findCollectionByNameOrId('voucher_redemptions')
      app.delete(r)
    } catch (_) {}
    try {
      const v = app.findCollectionByNameOrId('vouchers')
      app.delete(v)
    } catch (_) {}
  },
)
