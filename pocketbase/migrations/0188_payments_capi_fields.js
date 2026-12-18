// 0188 — META PIXEL / CAPI: campos de rastreio no pedido (payments).
//
//  1. capi_sent (bool) — marca que o evento Purchase já foi enviado à API de
//     Conversões do Meta (uma única vez por pedido).
//  2. fbp, fbc (text) — cookies do pixel (_fbp/_fbc) lidos no checkout.
//  3. client_ip, client_user_agent (text) — IP e user agent do comprador no
//     momento da criação do pedido (usados no match do evento Purchase).
//
// Idempotente: só acrescenta o que ainda não existe. bool NUNCA required.

migrate(
  (app) => {
    const pay = app.findCollectionByNameOrId('payments')
    if (!pay.fields.getByName('capi_sent')) {
      pay.fields.add(new BoolField({ name: 'capi_sent' }))
    }
    if (!pay.fields.getByName('fbp')) {
      pay.fields.add(new TextField({ name: 'fbp', max: 300 }))
    }
    if (!pay.fields.getByName('fbc')) {
      pay.fields.add(new TextField({ name: 'fbc', max: 300 }))
    }
    if (!pay.fields.getByName('client_ip')) {
      pay.fields.add(new TextField({ name: 'client_ip', max: 100 }))
    }
    if (!pay.fields.getByName('client_user_agent')) {
      pay.fields.add(new TextField({ name: 'client_user_agent', max: 500 }))
    }
    app.save(pay)
  },
  (app) => {
    const pay = app.findCollectionByNameOrId('payments')
    ;['capi_sent', 'fbp', 'fbc', 'client_ip', 'client_user_agent'].forEach((name) => {
      if (pay.fields.getByName(name)) {
        pay.fields.removeByName(name)
      }
    })
    app.save(pay)
  },
)
