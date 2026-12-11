// Campos de recusa do iPag no payments + tipo de e-mail de alerta antifraude.
//
//  - payments.payment_code / payments.payment_message: código (F1, HTTP_402,
//    status bruto) e mensagem sanitizada da recusa — gravados no momento da
//    recusa pelo ipag_payment.js e exibidos no Painel Vendas (linhas
//    recusadas/canceladas).
//  - email_logs.email_type: valor 'antifraud_alert' — aviso ao admin
//    (mateus@educacaosst.com.br) em recusa por antifraude, com idempotência
//    por e-mail log (padrão da 0148).
// Idempotente: só acrescenta o que ainda não existe.
migrate(
  (app) => {
    var payCol = app.findCollectionByNameOrId('payments')
    var changedPay = false
    function hasField(col, name) {
      try {
        col.fields.getByName(name)
        return true
      } catch (_) {
        return false
      }
    }
    if (!hasField(payCol, 'payment_code')) {
      payCol.fields.add(new TextField({ name: 'payment_code', max: 60 }))
      changedPay = true
    }
    if (!hasField(payCol, 'payment_message')) {
      payCol.fields.add(new TextField({ name: 'payment_message', max: 500 }))
      changedPay = true
    }
    if (changedPay) {
      app.save(payCol)
      console.log('[0151] payments: payment_code e payment_message criados')
    }

    var logsCol = app.findCollectionByNameOrId('email_logs')
    var emailTypeField = null
    try {
      emailTypeField = logsCol.fields.getByName('email_type')
    } catch (_) {
      emailTypeField = null
    }
    if (emailTypeField && emailTypeField.values) {
      var values = emailTypeField.values || []
      var hasVal = false
      for (var i = 0; i < values.length; i++) {
        if (values[i] === 'antifraud_alert') {
          hasVal = true
          break
        }
      }
      if (!hasVal) {
        values.push('antifraud_alert')
        emailTypeField.values = values
        app.save(logsCol)
        console.log('[0151] email_logs.email_type: antifraud_alert adicionado')
      }
    }
  },
  (app) => {
    var logsCol2 = app.findCollectionByNameOrId('email_logs')
    var etf = null
    try {
      etf = logsCol2.fields.getByName('email_type')
    } catch (_) {
      etf = null
    }
    if (etf && etf.values) {
      var vals = etf.values || []
      var keep = []
      for (var j = 0; j < vals.length; j++) {
        if (vals[j] !== 'antifraud_alert') keep.push(vals[j])
      }
      etf.values = keep
      app.save(logsCol2)
    }
  },
)
