// 0154 — Painel de Vendas: status 'expired' em payments, coleção app_settings
// (lista de e-mails de teste) e backfill dos pendentes vencidos.
migrate(
  (app) => {
    // 1. payments.status ganha o valor 'expired'
    var payCol = app.findCollectionByNameOrId('payments')
    var stField = null
    var campos = payCol.fields
    for (var fk in campos) {
      var f = campos[fk]
      if (f && f.name === 'status') {
        stField = f
        break
      }
    }
    if (stField) {
      var vals = []
      try {
        vals = (stField.get('values') || []).slice()
      } catch (_) {
        vals = (stField.values || []).slice()
      }
      var temExpired = false
      for (var iv = 0; iv < vals.length; iv++) {
        if (vals[iv] === 'expired') temExpired = true
      }
      if (!temExpired) {
        vals.push('expired')
        var gravou = false
        try {
          stField.set('values', vals)
          gravou = true
        } catch (_) {}
        if (!gravou) {
          stField.values = vals
        }
        app.save(payCol)
      }
    }

    // 2. coleção app_settings (config do admin; escrita só por hooks)
    var cfgCol
    try {
      cfgCol = app.findCollectionByNameOrId('app_settings')
    } catch (_) {
      cfgCol = new Collection({
        name: 'app_settings',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'key', type: 'text', required: true },
          { name: 'value', type: 'text' },
        ],
      })
      app.save(cfgCol)
      cfgCol = app.findCollectionByNameOrId('app_settings')
    }

    // 3. seed da lista de e-mails de teste (editável pelo admin no painel)
    var seedEmails =
      'mateus@educacaosst.com.br, profmateus@eduaccaosst.com.br, carvalho-mateus@hotmail.com, carvalhomateus@icloud.com'
    var existente = null
    try {
      existente = app.findFirstRecordByFilter('app_settings', "key = 'test_emails'")
    } catch (_) {
      existente = null
    }
    if (!existente) {
      var recSeed = new Record(cfgCol)
      recSeed.set('key', 'test_emails')
      recSeed.set('value', seedEmails)
      app.save(recSeed)
    }

    // 4. índice para a varredura do cron de expiração
    app
      .db()
      .newQuery(
        'CREATE INDEX IF NOT EXISTS idx_payments_status_created ON payments (status, created)',
      )
      .execute()

    // 5. backfill: pendentes vencidos → expired (Pix >24 h; cartão >1 h).
    // Nada é apagado — só marca. Offset sempre 0 porque os salvos deixam de
    // casar com o filtro; guard contra loop infinito se um save falhar.
    var cutoffPix = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
    var cutoffCard = new Date(Date.now() - 1 * 3600 * 1000).toISOString()
    var filtroBf =
      "status = 'pending' && (created <= '" +
      cutoffPix +
      "' || (installments > 1 && created <= '" +
      cutoffCard +
      "'))"
    var corrigidos = 0
    var guard = 0
    for (;;) {
      guard++
      if (guard > 200) break
      var pg = app.findRecordsByFilter('payments', filtroBf, '', 500, 0)
      if (pg.length === 0) break
      var salvos = 0
      for (var i = 0; i < pg.length; i++) {
        try {
          pg[i].set('status', 'expired')
          if (String(pg[i].getString('payment_message') || '') === '') {
            pg[i].set('payment_message', 'Expirado sem pagamento')
          }
          app.save(pg[i])
          salvos++
          corrigidos++
        } catch (errBf) {
          // fica para o cron da próxima hora
          break
        }
      }
      if (salvos === 0) break
    }
    console.log('[0154] backfill expirados: ' + corrigidos)
  },
  (app) => {
    // rollback: sem reversão de dados
  },
)
