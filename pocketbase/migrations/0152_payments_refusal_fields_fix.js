// Corretiva da 0151: campos payment_code/payment_message em payments.
// Na JSVM, fields.getByName() não lança para campo inexistente (retorna vazio),
// então a checagem da 0151 julgou os campos existentes e não os criou.
// Aqui: tenta ADICIONAR e captura o erro de duplicata (ErrFieldDuplicate).
migrate(
  (app) => {
    var payCol = app.findCollectionByNameOrId('payments')
    var added = []
    try {
      payCol.fields.add(new TextField({ name: 'payment_code', max: 60 }))
      added.push('payment_code')
    } catch (e1) {
      console.log('[0152] payment_code: ' + (e1 && e1.message ? e1.message : e1))
    }
    try {
      payCol.fields.add(new TextField({ name: 'payment_message', max: 500 }))
      added.push('payment_message')
    } catch (e2) {
      console.log('[0152] payment_message: ' + (e2 && e2.message ? e2.message : e2))
    }
    if (added.length > 0) {
      app.save(payCol)
      console.log('[0152] payments: criados ' + added.join(', '))
    }
  },
  (app) => {
    // down: remove os campos se existirem (best-effort)
    try {
      var col = app.findCollectionByNameOrId('payments')
      try {
        col.fields.removeByName('payment_code')
      } catch (_) {}
      try {
        col.fields.removeByName('payment_message')
      } catch (_) {}
      app.save(col)
    } catch (_) {}
  },
)
