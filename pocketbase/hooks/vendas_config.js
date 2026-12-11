// ---------------------------------------------------------------------------
// VENDAS — CONTAS DE TESTE + EXPIRAÇÃO DE PENDENTES (v0.0.442)
//
// Rotas (somente admin; gate de papel DENTRO do handler):
//   GET  /backend/v1/admin/vendas/config-testes — lista atual "E-mails de teste"
//   POST /backend/v1/admin/vendas/config-testes — substitui a lista (JSON {emails})
//
// Cron (a cada hora): marca EXPIRADO o Pix pendente há mais de 24 h e o
// cartão pendente há mais de 1 h; corrige Pix recusado que na verdade expirou
// (status failed + EXPIRADO na mensagem volta a expired). NADA é apagado.
//
// A lista vive em app_settings (key = 'test_emails', valores separados por
// vírgula) — semeada pela migração 0154 com os 4 e-mails do usuário.
//
// CONVENÇÃO JSVM: toda a lógica fica INLINE no callback — sem imports e sem
// declarações top-level no arquivo ("Hook scoping error").
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/admin/vendas/config-testes',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }
    try {
      var emailsPadrao = [
        'mateus@educacaosst.com.br',
        'profmateus@eduaccaosst.com.br',
        'carvalho-mateus@hotmail.com',
        'carvalhomateus@icloud.com',
      ]
      var emails = []
      try {
        var recs = $app.findRecordsByFilter('app_settings', "key = 'test_emails'", '', 1, 0)
        if (recs.length > 0) {
          var bruto = String(recs[0].get('value') || '')
          var pedacos = bruto.split(',')
          for (var i = 0; i < pedacos.length; i++) {
            var v = pedacos[i].trim().toLowerCase()
            if (v !== '' && emails.indexOf(v) === -1) emails.push(v)
          }
        }
      } catch (cfgErr) {
        console.error('[vendas-config] falha ao ler test_emails: ' + cfgErr.message)
      }
      if (emails.length === 0) emails = emailsPadrao
      return e.json(200, { emails: emails, padrao: emailsPadrao })
    } catch (err) {
      console.error('[vendas-config] falha no GET:', err && err.message ? err.message : err)
      return e.json(500, { error: 'Erro ao carregar e-mails de teste' })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/admin/vendas/config-testes',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }
    try {
      var body = e.requestInfo().body || {}
      var lista = Array.isArray(body.emails) ? body.emails : []
      var limpos = []
      for (var i = 0; i < lista.length; i++) {
        var v = String(lista[i] || '')
          .trim()
          .toLowerCase()
          .replace(/["'\\]/g, '')
        if (v !== '' && v.indexOf('@') !== -1 && limpos.indexOf(v) === -1) limpos.push(v)
      }
      if (limpos.length === 0) {
        return e.json(400, { error: 'Informe ao menos um e-mail válido' })
      }
      var existe = null
      try {
        var recs = $app.findRecordsByFilter('app_settings', "key = 'test_emails'", '', 1, 0)
        if (recs.length > 0) existe = recs[0]
      } catch (_) {}
      var valor = limpos.join(',')
      if (existe) {
        existe.set('value', valor)
        $app.save(existe)
      } else {
        var col = $app.findCollectionByNameOrId('app_settings')
        var novo = new Record(col)
        novo.set('key', 'test_emails')
        novo.set('value', valor)
        $app.save(novo)
      }
      // Cards do painel de Vendas têm cache de 60s — invalida para refletir já.
      try {
        $app.store().set('admin_vendas_cards', null)
      } catch (_) {}
      return e.json(200, { ok: true, emails: limpos })
    } catch (err) {
      console.error('[vendas-config] falha no POST:', err && err.message ? err.message : err)
      return e.json(500, { error: 'Erro ao salvar e-mails de teste' })
    }
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// CRON horário — expiração de pendentes e correção de status.
// Pix: pendente há mais de 24 h → EXPIRADO. Cartão: pendente há mais de 1 h →
// EXPIRADO (nunca foi pago; tentativa morta). Pix com status failed cuja
// mensagem indica expiração → EXPIRADO (não é recusa). Sem apagar nada.
// ---------------------------------------------------------------------------
cronAdd('0 * * * *', () => {
  var agora = Date.now()
  var expiradoPixIso = new Date(agora - 24 * 3600 * 1000).toISOString()
  var expiradoCartaoIso = new Date(agora - 1 * 3600 * 1000).toISOString()
  var marcados = 0
  var corrigidos = 0

  // 1) Pix pendente há mais de 24 h
  try {
    var pixPg = $app.findRecordsByFilter(
      'payments',
      "status = 'pending' && installments <= 1 && created < '" + expiradoPixIso + "'",
      '-created',
      500,
      0,
    )
    for (var i = 0; i < pixPg.length; i++) {
      try {
        pixPg[i].set('status', 'expired')
        if (String(pixPg[i].get('payment_message') || '') === '') {
          pixPg[i].set('payment_message', 'Pix expirado sem pagamento (24 h).')
        }
        $app.save(pixPg[i])
        marcados++
      } catch (errPix) {
        console.error('[vendas-cron] falha ao expirar pix ' + pixPg[i].id + ': ' + errPix.message)
      }
    }
  } catch (err1) {
    console.error('[vendas-cron] falha na varredura de pix pendente: ' + err1.message)
  }

  // 2) Cartão pendente há mais de 1 h (paginado — pode haver muitos)
  try {
    var off = 0
    for (;;) {
      var cartPg = $app.findRecordsByFilter(
        'payments',
        "status = 'pending' && installments > 1 && created < '" + expiradoCartaoIso + "'",
        '-created',
        500,
        off,
      )
      for (var j = 0; j < cartPg.length; j++) {
        try {
          cartPg[j].set('status', 'expired')
          if (String(cartPg[j].get('payment_message') || '') === '') {
            cartPg[j].set('payment_message', 'Cartão pendente sem aprovação (1 h).')
          }
          $app.save(cartPg[j])
          marcados++
        } catch (errCrt) {
          console.error(
            '[vendas-cron] falha ao expirar cartao ' + cartPg[j].id + ': ' + errCrt.message,
          )
        }
      }
      if (cartPg.length < 500) break
      off += 500
    }
  } catch (err2) {
    console.error('[vendas-cron] falha na varredura de cartao pendente: ' + err2.message)
  }

  // 3) Pix marcado como failed/recusado que na verdade EXPIROU sem pagamento:
  //    status volta a expired (o iPag devolve canceled/expired para QR vencido).
  try {
    var offF = 0
    for (;;) {
      var pixFail = $app.findRecordsByFilter(
        'payments',
        "status = 'failed' && installments <= 1",
        '-created',
        500,
        offF,
      )
      for (var k = 0; k < pixFail.length; k++) {
        var msg = (
          String(pixFail[k].get('payment_message') || '') +
          ' ' +
          String(pixFail[k].get('payment_code') || '')
        ).toUpperCase()
        if (msg.indexOf('EXPIR') !== -1) {
          try {
            pixFail[k].set('status', 'expired')
            $app.save(pixFail[k])
            corrigidos++
          } catch (errFx) {
            console.error(
              '[vendas-cron] falha ao corrigir pix expirado ' +
                pixFail[k].id +
                ': ' +
                errFx.message,
            )
          }
        }
      }
      if (pixFail.length < 500) break
      offF += 500
    }
  } catch (err3) {
    console.error('[vendas-cron] falha na correcao de pix failed: ' + err3.message)
  }

  // invalida o cache dos cards para os números refletirem na próxima carga
  try {
    $app.store().set('admin_vendas_cards', null)
  } catch (_) {}

  console.log('[vendas-cron] ok: expirados=' + marcados + ' pixRecuperados=' + corrigidos)
})
