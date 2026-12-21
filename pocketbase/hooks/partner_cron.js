// ---------------------------------------------------------------------------
// partner_cron.js — EMPRESAS PARCEIRAS: aviso de contrato a vencer.
//
// Cron diário às 08:10 horário de São Paulo (cronAdd "10 11 * * *" — o
// servidor roda em UTC e SP é UTC-3 sem horário de verão). Para cada empresa
// ativa cujo contrato vence em EXATAMENTE 15 dias (garante UMA vez por
// contrato), envia e-mail para mateus@educacaosst.com.br:
//   "Contrato da {empresa} vence em {data} — {n} funcionários ativos"
// (n = vinculados ativos, contagem em memória) e registra em email_logs.
//
// REGRAS JSVM: dentro do cronAdd TUDO é declarado no corpo do callback (sem
// imports, sem declarações top-level visíveis). Contagem SEMPRE em memória
// (findRecordsByFilter + loop manual) — newQuery com COUNT/SUM dá panic.
// ---------------------------------------------------------------------------

cronAdd('empresas_contrato_aviso', '10 11 * * *', function () {
  function hojeYmd() {
    return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
  }

  function somarDias(ymd, dias) {
    var p = String(ymd).slice(0, 10).split('-')
    var ms = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) + dias * 24 * 3600 * 1000
    return new Date(ms).toISOString().slice(0, 10)
  }

  function formatarData(ymd) {
    var p = String(ymd).slice(0, 10).split('-')
    return p[2] + '/' + p[1] + '/' + p[0]
  }

  var apiKey = ($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()

  try {
    var hoje = hojeYmd()
    var alvo = somarDias(hoje, 15) // vence em EXATAMENTE 15 dias
    var empresas = $app.findRecordsByFilter(
      'partner_companies',
      'active = true',
      '-created',
      500,
      0,
    )

    for (var i = 0; i < empresas.length; i++) {
      var emp = empresas[i]
      var contrato = ''
      try {
        contrato = String(emp.getString('contract_end_date') || '')
          .trim()
          .slice(0, 10)
      } catch (_) {}
      if (!contrato || contrato !== alvo) continue // só o dia exato: 1 aviso por contrato

      // Contagem de vinculados ativos EM MEMÓRIA (nada de COUNT SQL).
      var ativos = 0
      var off = 0
      for (;;) {
        var pg = null
        try {
          pg = $app.findRecordsByFilter(
            'users',
            'partner_company = {:emp} && contract_end_date >= {:hoje}',
            '-created',
            200,
            off,
            { emp: emp.id, hoje: hoje },
          )
        } catch (fErr) {
          pg = null
        }
        if (!pg || !pg.length) break
        ativos += pg.length
        if (pg.length < 200) break
        off += 200
      }

      var nome = String(emp.getString('name') || '')
      var texto =
        'Contrato da ' +
        nome +
        ' vence em ' +
        formatarData(contrato) +
        ' — ' +
        ativos +
        ' funcionários ativos'

      var okEnvio = false
      var erroEnvio = ''
      if (apiKey) {
        try {
          var res = $http.send({
            url: 'https://api.brevo.com/v3/smtp/email',
            method: 'POST',
            headers: {
              'api-key': apiKey,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
              to: [{ email: 'mateus@educacaosst.com.br', name: 'Mateus' }],
              subject: 'Contrato a vencer — ' + nome,
              htmlContent:
                '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8" /></head><body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;"><div style="padding:32px 12px;"><div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;"><div style="height:6px;background-color:#E8792B;font-size:0;line-height:0;">&nbsp;</div><div style="padding:28px 40px;"><p style="margin:0 0 16px;font-size:16px;line-height:26px;color:#334155;">' +
                texto +
                '</p></div></div></div></body></html>',
            }),
            timeout: 20,
          })
          okEnvio = res.statusCode >= 200 && res.statusCode < 300
          if (!okEnvio) erroEnvio = 'Brevo HTTP ' + res.statusCode
        } catch (envErr) {
          erroEnvio = envErr && envErr.message ? envErr.message : 'erro desconhecido'
        }
      } else {
        erroEnvio = 'BREVO_API_KEY ausente'
      }

      try {
        var colLog = $app.findCollectionByNameOrId('email_logs')
        var recLog = new Record(colLog)
        recLog.set('recipient_email', 'mateus@educacaosst.com.br')
        recLog.set('recipient_name', 'Mateus')
        recLog.set('email_type', 'partner_contract')
        recLog.set('sent', !!okEnvio)
        if (okEnvio) recLog.set('sent_at', new Date().toISOString())
        recLog.set('error_message', okEnvio ? '' : erroEnvio)
        $app.save(recLog)
      } catch (lgErr) {
        console.error('[empresas] falha ao gravar email_logs: ' + (lgErr && lgErr.message))
      }

      console.log('[empresas] aviso de contrato: ' + texto + ' (enviado=' + okEnvio + ')')
    }
  } catch (err) {
    console.error('[empresas] falha no cron de contrato: ' + (err && err.message))
  }
})
