// MENTORIA — e-mails (confirmação + lembretes): adiciona os email_type que o
// mentorship_email_lib.js grava em email_logs e que NÃO existiam no select:
//   - mentoria_confirmacao  → confirmação (mentorado + mentor, pós-pagamento)
//   - mentoria_lembrete24h  → lembrete 24h antes (cron — próxima rodada)
//   - mentoria_lembrete1h   → lembrete 1h antes (cron — próxima rodada)
// Sem esses valores, $app.save(logRecord) falha (validation error do select)
// e a idempotência/auditoria de envio perde o histórico.
// Idempotente: só acrescenta o valor se ainda não existir (padrão da 0148).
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
      var toAdd = ['mentoria_confirmacao', 'mentoria_lembrete24h', 'mentoria_lembrete1h']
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
        console.log('[0161] email_logs.email_type: tipos de mentoria adicionados')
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
        if (
          values2[j] !== 'mentoria_confirmacao' &&
          values2[j] !== 'mentoria_lembrete24h' &&
          values2[j] !== 'mentoria_lembrete1h'
        ) {
          newValues.push(values2[j])
        }
      }
      emailTypeField.values = newValues
      app.save(logsCol)
    }
  },
)
