// ============================================================================
// 0204 — limpeza dos registros de teste da sonda QA de e-mails do colunista
// (idempotente; no-op em qualquer cópia onde não existam)
// ----------------------------------------------------------------------------
// A sonda QA da rodada 0.0.539 criou registros em email_logs com destinatário
// contendo "+temp@" para validar os 5 e-mails do colunista. Aqui eles são
// removidos por seleção exata de recipient_email contendo "+temp@" — nunca
// toca em log de usuário real.
// ============================================================================
migrate(
  (app) => {
    try {
      var col = app.findCollectionByNameOrId('email_logs')
      var lixo = app.findRecordsByFilter(col, 'recipient_email ~ "+temp@"', '', 0, 0)
      for (var i = 0; i < lixo.length; i++) {
        app.delete(lixo[i])
      }
      if (lixo.length > 0) {
        console.log('[0204] registros de teste de e-mail removidos: ' + lixo.length)
      }
    } catch (err) {
      console.log('[0204] nada a limpar: ' + (err && err.message ? err.message : err))
    }
  },
  (app) => {
    // down: nada a desfazer
  },
)
