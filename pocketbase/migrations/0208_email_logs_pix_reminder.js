// ---------------------------------------------------------------------------
// 0208 — LEMBRETE DE PIX PENDENTE: valor 'pix_reminder' no select email_type.
//
// O cron do hook pix_reminder.js grava o envio no Log de E-mails com
// email_type='pix_reminder' — sem esse valor no select, $app.save(logRecord)
// falha e o Log perde o histórico (padrão das migrações 0131/0148/0161).
// Idempotente: só acrescenta o valor se ainda não existir.
// ---------------------------------------------------------------------------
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
      var hasValue = false
      for (var i = 0; i < values.length; i++) {
        if (values[i] === 'pix_reminder') {
          hasValue = true
          break
        }
      }
      if (!hasValue) {
        values.push('pix_reminder')
        emailTypeField.values = values
        app.save(logsCol)
        console.log("[0208] email_logs.email_type: 'pix_reminder' adicionado")
      } else {
        console.log("[0208] 'pix_reminder' já existe em email_logs.email_type — nada a fazer")
      }
    }
  },
  (app) => {
    var logsCol2 = app.findCollectionByNameOrId('email_logs')
    try {
      var f = logsCol2.fields.getByName('email_type')
      var vals = f.values || []
      var keep = []
      for (var j = 0; j < vals.length; j++) {
        if (vals[j] !== 'pix_reminder') keep.push(vals[j])
      }
      f.values = keep
      app.save(logsCol2)
    } catch (_) {}
  },
)
