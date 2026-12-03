// E-MAILS DE COMPRA (parte 2, anti-duplicação) — valores que o ipag_webhook
// (v0.0.420+) grava em email_logs mas que NÃO existiam no select email_type:
//   - sale_alert        → e-mail "Nova venda" ao admin (mateus@educacaosst.com.br)
//   - magazine_purchase → confirmação de compra avulsa de revista ao comprador
// Sem esses valores, $app.save(logRecord) do webhook falha silenciosamente
// (validation error do select) e o Painel Vendas perde o histórico de envio —
// além de quebrar a idempotência por email_logs.
// Idempotente: só acrescenta o valor se ainda não existir (padrão da 0131).
migrate(
  (app) => {
    var logsCol = app.findCollectionByNameOrId('email_logs')
    var emailTypeField = null
    try {
      emailTypeField = logsCol.fields.getByName('email_type')
    } catch (_) {
      emailTypeField = null
    }

    if (emailTypeField && emailTypeField.values) {
      var values = emailTypeField.values || []
      var changed = false
      var toAdd = ['sale_alert', 'magazine_purchase']
      for (var a = 0; a < toAdd.length; a++) {
        var hasValue = false
        for (var i = 0; i < values.length; i++) {
          if (values[i] === toAdd[a]) {
            hasValue = true
            break
          }
        }
        if (!hasValue) {
          values.push(toAdd[a])
          changed = true
        }
      }
      if (changed) {
        emailTypeField.values = values
        app.save(logsCol)
        console.log('[0148] email_logs.email_type: sale_alert e magazine_purchase adicionados')
      }
    }
  },
  (app) => {
    var logsCol = app.findCollectionByNameOrId('email_logs')
    var emailTypeField = null
    try {
      emailTypeField = logsCol.fields.getByName('email_type')
    } catch (_) {
      emailTypeField = null
    }

    if (emailTypeField && emailTypeField.values) {
      var values2 = emailTypeField.values || []
      var newValues = []
      for (var j = 0; j < values2.length; j++) {
        if (values2[j] !== 'sale_alert' && values2[j] !== 'magazine_purchase') {
          newValues.push(values2[j])
        }
      }
      emailTypeField.values = newValues
      app.save(logsCol)
    }
  },
)
