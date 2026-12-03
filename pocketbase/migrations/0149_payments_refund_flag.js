// 0149 — MENTORIAS 2B: suporte ao fluxo de reembolso do webhook iPag.
//
// O ramo de reembolso do ipag_webhook.js (mentoria paga cujo slot foi vendido
// para OUTRA pessoa) precisa de:
//  1. payments.refund_flag (bool, opcional) — marca o pagamento para
//     reembolso manual pelo admin (bool NUNCA required: false = vazio).
//  2. email_logs.email_type += 'refund_alert' — registra o e-mail
//     "Reembolso necessário — mentoria" enviado a mateus@educacaosst.com.br.
//
// Idempotente: só acrescenta se ainda não existir.

migrate(
  (app) => {
    const pay = app.findCollectionByNameOrId('payments')
    if (!pay.fields.getByName('refund_flag')) {
      pay.fields.add(new BoolField({ name: 'refund_flag' }))
    }
    app.save(pay)

    const logs = app.findCollectionByNameOrId('email_logs')
    const sel = logs.fields.getByName('email_type')
    const vals = sel.values || []
    if (vals.indexOf('refund_alert') === -1) {
      vals.push('refund_alert')
      sel.values = vals
    }
    app.save(logs)
  },
  (app) => {
    const pay = app.findCollectionByNameOrId('payments')
    if (pay.fields.getByName('refund_flag')) {
      pay.fields.removeByName('refund_flag')
      app.save(pay)
    }
    const logs = app.findCollectionByNameOrId('email_logs')
    const sel2 = logs.fields.getByName('email_type')
    const vals2 = (sel2.values || []).filter(function (v) {
      return v !== 'refund_alert'
    })
    sel2.values = vals2
    app.save(logs)
  },
)
