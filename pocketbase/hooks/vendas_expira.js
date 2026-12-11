// ---------------------------------------------------------------------------
// CRON HORÁRIO — EXPIRAÇÃO DE PAGAMENTOS (regra do painel de Vendas)
//
// Regra do usuário (uma frase): Pix pendente há mais de 24 h → EXPIRADO;
// cartão (installments > 1) pendente há mais de 1 h → EXPIRADO. NADA é
// apagado: só muda status de pending → expired (nunca toca 'paid').
//
// Motivo gravado em payment_message (campo já existente pela 0152) para
// aparecer no painel. Idempotente: só pega status='pending', logo na segunda
// passada não encontra nada. A migração 0154 já corrigiu os ~50 pendentes
// antigos pela mesma regra (backfill único no deploy).
// ---------------------------------------------------------------------------
cronAdd('vendas_expira_pagamentos', '0 * * * *', () => {
  var agora = Date.now()

  // Pix: pendente há mais de 24 h.
  var cutoffPix = new Date(agora - 24 * 3600 * 1000).toISOString()
  // Cartão: pendente há mais de 1 h.
  var cutoffCartao = new Date(agora - 3600 * 1000).toISOString()

  var expirados = 0
  var falhas = 0

  // JSVM: parser de filtro não tem operador "in" — cadeia OR de igualdades
  // (padrão do projeto, v0.0.396). Pendentes são poucos; 500/página basta.
  function vencer(cutoffIso, filtroForma, motivo) {
    var off = 0
    for (;;) {
      var pg
      try {
        pg = $app.findRecordsByFilter(
          'payments',
          "status = 'pending' && created < '" + cutoffIso + "' && (" + filtroForma + ')',
          '-created',
          500,
          off,
        )
      } catch (err) {
        console.error('[vendas-expira] falha na busca (' + motivo + '): ' + err.message)
        falhas++
        return
      }
      for (var i = 0; i < pg.length; i++) {
        try {
          pg[i].set('status', 'expired')
          pg[i].set('payment_code', 'EXPIRED')
          pg[i].set('payment_message', motivo)
          $app.save(pg[i])
          expirados++
        } catch (err) {
          falhas++
          console.error('[vendas-expira] falha ao salvar ' + pg[i].id + ': ' + err.message)
        }
      }
      if (pg.length < 500) break
      off += 500
    }
  }

  vencer(cutoffPix, 'installments <= 1', 'Pix não pago em 24 h — expirado automaticamente.')
  vencer(
    cutoffCartao,
    'installments > 1',
    'Cartão não processado em 1 h — expirado automaticamente.',
  )

  if (expirados > 0 || falhas > 0) {
    console.log('[vendas-expira] pix/cartão: expirados=' + expirados + ' falhas=' + falhas)
  }
})
