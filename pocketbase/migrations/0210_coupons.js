// ---------------------------------------------------------------------------
// 0210 — CUPONS DE DESCONTO (PASSO 2, só backend).
//
// Coleção "coupons": cupom de desconto em R$ ou %.
//   - code (text, guardado em MAIÚSCULAS; unicidade checada no hook
//     create/update de cupons.js — SEM índice, mesmo padrão dos vouchers)
//   - discount_type (select simples: percent | fixed)
//   - discount_value (number — % quando percent, R$ quando fixed)
//   - applies_to (select MÚLTIPLO: subscription, magazine, course, mentorship)
//   - max_uses (number, 0 = ilimitado)
//   - expires_at (date, opcional)
//   - active (bool)
//   - note (text)
//
// Em "payments": coupon_code (text) e discount_amount (number) — o webhook
// iPag e o admin NÃO são tocados.
//
// Regras de coupons: só admin/superuser (null), como as coleções vouchers —
// a validação e o uso pelo aluno são pelas rotas custom de cupons.js.
//
// Idempotente (padrão da 0193): cria campos, salva, DEPOIS grava as regras
// (regra citando campo inexistente morre com "unknown field"). NENHUM índice
// (Collection não suporta .set('indexes',...) no JSVM desta plataforma).
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    // ---------- 1. coleção coupons ----------
    let coupons = null
    try {
      coupons = app.findCollectionByNameOrId('coupons')
    } catch (_) {
      coupons = null
    }

    if (!coupons) {
      coupons = new Collection({
        name: 'coupons',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'code', type: 'text', required: true, max: 60 },
          {
            name: 'discount_type',
            type: 'select',
            maxSelect: 1,
            values: ['percent', 'fixed'],
            required: true,
          },
          { name: 'discount_value', type: 'number', required: false, min: 0 },
          {
            name: 'applies_to',
            type: 'select',
            maxSelect: 4,
            values: ['subscription', 'magazine', 'course', 'mentorship'],
            required: true,
          },
          { name: 'max_uses', type: 'number', onlyInt: true, min: 0 },
          { name: 'expires_at', type: 'date' },
          { name: 'active', type: 'bool' },
          { name: 'note', type: 'text', max: 500 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(coupons)
      console.log('[0210] coleção coupons criada')
    } else {
      let mudou = false
      if (!coupons.fields.getByName('code')) {
        coupons.fields.add(new TextField({ name: 'code', required: true, max: 60 }))
        mudou = true
      }
      if (!coupons.fields.getByName('discount_type')) {
        coupons.fields.add(
          new SelectField({
            name: 'discount_type',
            maxSelect: 1,
            values: ['percent', 'fixed'],
            required: true,
          }),
        )
        mudou = true
      }
      if (!coupons.fields.getByName('discount_value')) {
        coupons.fields.add(new NumberField({ name: 'discount_value', required: false, min: 0 }))
        mudou = true
      }
      if (!coupons.fields.getByName('applies_to')) {
        coupons.fields.add(
          new SelectField({
            name: 'applies_to',
            maxSelect: 4,
            values: ['subscription', 'magazine', 'course', 'mentorship'],
            required: true,
          }),
        )
        mudou = true
      }
      if (!coupons.fields.getByName('max_uses')) {
        coupons.fields.add(new NumberField({ name: 'max_uses', onlyInt: true, min: 0 }))
        mudou = true
      }
      if (!coupons.fields.getByName('expires_at')) {
        coupons.fields.add(new DateField({ name: 'expires_at' }))
        mudou = true
      }
      if (!coupons.fields.getByName('active')) {
        coupons.fields.add(new BoolField({ name: 'active' }))
        mudou = true
      }
      if (!coupons.fields.getByName('note')) {
        coupons.fields.add(new TextField({ name: 'note', max: 500 }))
        mudou = true
      }
      if (mudou) {
        app.save(coupons)
        console.log('[0210] campos faltantes adicionados a coupons')
      }
    }

    // ---------- 2. payments: coupon_code + discount_amount ----------
    let payments = null
    try {
      payments = app.findCollectionByNameOrId('payments')
    } catch (_) {
      payments = null
    }
    if (!payments) throw new Error('[0210] coleção payments não encontrada')

    let mudouPayments = false
    if (!payments.fields.getByName('coupon_code')) {
      payments.fields.add(new TextField({ name: 'coupon_code', max: 60 }))
      mudouPayments = true
    }
    if (!payments.fields.getByName('discount_amount')) {
      payments.fields.add(new NumberField({ name: 'discount_amount', min: 0 }))
      mudouPayments = true
    }
    if (mudouPayments) {
      app.save(payments)
      console.log('[0210] campos coupon_code/discount_amount adicionados a payments')
    }

    // ---------- 3. regras de coupons: só admin/superuser (null) ----------
    const c = app.findCollectionByNameOrId('coupons')
    c.listRule = null
    c.viewRule = null
    c.createRule = null
    c.updateRule = null
    c.deleteRule = null
    app.save(c)
    console.log('[0210] regras admin-only gravadas em coupons')
  },
  (app) => {
    // down: remove os campos de payments e apaga a coleção coupons
    try {
      const pays = app.findCollectionByNameOrId('payments')
      if (pays.fields.getByName('coupon_code')) pays.fields.removeByName('coupon_code')
      if (pays.fields.getByName('discount_amount')) pays.fields.removeByName('discount_amount')
      app.save(pays)
    } catch (e2) {
      console.log('[0210 down] falha ao remover campos de payments: ' + (e2 && e2.message))
    }
    try {
      const col = app.findCollectionByNameOrId('coupons')
      app.delete(col)
    } catch (_) {}
  },
)
