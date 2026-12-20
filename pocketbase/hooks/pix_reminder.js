// ---------------------------------------------------------------------------
// pix_reminder.js — CRON a cada 30 min: lembrete por e-mail de Pix pendente.
//
// Regra do dono (uma frase): pagamento Pix pendente gerado há mais de 2 h e
// menos de 22 h recebe UM e-mail (flag pix_reminder_sent_at) entre 08h e 21h
// de São Paulo — fora da janela, não envia e espera o próximo tick.
//
// REGRAS JSVM (rígidas neste runtime):
//   - NEM funções top-level NOMEADAS de outros arquivos NEM IIFE de outro
//     arquivo são visíveis dentro dos callbacks abaixo. TODA a lógica usada
//     está INLINE dentro do próprio callback (padrão de mentorship_crons.js).
//   - Logs SEMPRE via console.log/console.error (visíveis no stream "hooks").
//
// Coleções (schema espelhado): payments (status: pending|paid|failed|expired;
// installments; plan_id; product_type; amount; pix_reminder_sent_at),
// subscription_plans (name, pix_price, price_yearly), users (name, email,
// verified), email_logs (email_type select — valor 'pix_reminder' adicionado
// pela migração 0208).
//
// Como a forma de pagamento é gravada: o checkout só cria payment com
// installments=1 para Pix (cartão vem com installments > 1 — o cron
// vendas_expira.js usa exatamente essa regra; ipag_payment grava installments
// do cartão). Não há campo explícito de "método" em payments.
//
// URL do botão: o fluxo real de assinatura/checkout é /assinar (única página
// pública de planos/checkout — CheckoutModal/SubscriptionCheckoutModal rodam
// nela; revistas/cursos têm telas próprias, mas o lembrete cobre assinatura).
//
// SECRETS: BREVO_API_KEY — lido via $secrets.get com .trim(); NUNCA logar.
//
// *** TEMP-SONDA (remover antes do commit): cron '* * * * *', janela mínima
// *** de 12 s, filtro payment_message='TESTE_PIX_REMINDER' e rotas
// *** /backend/v1/pix-reminder/test-setup e test-cleanup (sem auth).
// ---------------------------------------------------------------------------
cronAdd('pix_lembrete', '* * * * *', function () {
  var agora = Date.now()

  // Janela 08h–21h em São Paulo (America/Sao_Paulo, UTC-3, sem DST).
  // Mesma técnica de mentorship_crons.js: converte o agora UTC para o relógio
  // de SP somando o offset do Date local e subtraindo 3h.
  var agoraSp = new Date(agora + new Date().getTimezoneOffset() * 60000 - 3 * 3600000)
  var horaSp = agoraSp.getHours()
  if (horaSp < 8 || horaSp >= 21) {
    console.log('[pix-lembrete] fora da janela 08h–21h (hora SP=' + horaSp + ') — nada enviado')
    return
  }

  var apiKey = ($secrets.get('BREVO_API_KEY') || '').trim()
  if (!apiKey) apiKey = ($os.getenv('BREVO_API_KEY') || '').trim()
  if (!apiKey) {
    console.error('[pix-lembrete] BREVO_API_KEY não configurada — cron abortado')
    return
  }

  var horaMin = 12 * 1000 // TEMP-SONDA: em produção volta a ser 2 * 3600 * 1000
  var horaMax = 22 * 3600 * 1000
  var cutoffMin = new Date(agora - horaMax).toISOString() // criado > 22 h atrás: fora
  var cutoffMax = new Date(agora - horaMin).toISOString() // criado <= 2 h atrás: ainda cedo

  function pixEsc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }
  function fmtBRL(v) {
    var n = Number(v) || 0
    return 'R$ ' + n.toFixed(2).replace('.', ',')
  }

  function pixLogar(to, toName, ok, userRel, erro) {
    try {
      var col = $app.findCollectionByNameOrId('email_logs')
      var rec = new Record(col)
      rec.set('recipient_email', String(to || ''))
      rec.set('recipient_name', String(toName || ''))
      rec.set('email_type', 'pix_reminder')
      rec.set('sent', !!ok)
      if (ok) rec.set('sent_at', new Date().toISOString())
      rec.set('error_message', ok ? '' : String(erro || 'erro desconhecido'))
      if (userRel) rec.set('user', userRel)
      $app.save(rec)
    } catch (lgErr) {
      console.error('[pix-lembrete] falha ao gravar email_logs: ' + lgErr.message)
    }
  }

  // Visual idêntico ao shell dos e-mails da plataforma (mentorship_crons.js).
  function pixShell(o) {
    var font = 'Arial,Helvetica,sans-serif'
    return (
      '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /><title>Educação SST</title></head>' +
      '<body style="margin:0;padding:0;background-color:#f1f5f9;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
      '<tr><td style="height:6px;background-color:#E8792B;font-size:0;line-height:0;">&nbsp;</td></tr>' +
      '<tr><td align="center" style="padding:28px 40px 8px;font-family:' +
      font +
      ';">' +
      '<img src="https://www.educacaosst.com.br/icon-192.png" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;" />' +
      '<p style="margin:0;font-size:16px;font-weight:bold;color:#0f172a;">Educação SST</p></td></tr>' +
      '<tr><td align="center" style="padding:16px 40px 0;"><span style="display:inline-block;padding:8px 24px;background-color:#FEF3C7;border-radius:50px;font-family:' +
      font +
      ';font-size:13px;font-weight:bold;color:#92400E;letter-spacing:1px;">PIX PENDENTE</span></td></tr>' +
      '<tr><td align="center" style="padding:24px 40px 0;font-family:' +
      font +
      ';"><h2 style="margin:0;font-size:26px;color:#1e293b;">Seu Pix está quase expirando</h2></td></tr>' +
      '<tr><td style="padding:20px 40px 0;font-family:' +
      font +
      ';font-size:16px;line-height:26px;color:#334155;">' +
      '<p style="margin:0 0 16px;">Olá, <strong>' +
      pixEsc(o.nome) +
      '</strong>! Seja bem-vindo à Educação SST.</p>' +
      '<p style="margin:0 0 16px;">Vimos que você gerou um Pix de <strong>' +
      pixEsc(o.valor) +
      '</strong> para o <strong>' +
      pixEsc(o.produto) +
      '</strong>, mas ainda não recebemos a confirmação do pagamento. O Pix expira em 24 horas após ser gerado.</p>' +
      '<p style="margin:0 0 16px;">Se você já pagou, pode ignorar este e-mail: a liberação acontece automaticamente.</p>' +
      '</td></tr>' +
      '<tr><td align="center" style="padding:32px 40px 8px;"><a href="' +
      pixEsc(o.cta) +
      '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
      font +
      ';font-size:17px;font-weight:bold;color:#0f172a;background-color:#facc15;text-decoration:none;border-radius:10px;">Concluir minha assinatura</a></td></tr>' +
      (o.ativacao
        ? '<tr><td align="center" style="padding:0 40px 8px;font-family:' +
          font +
          ';font-size:15px;"><p style="margin:0 0 10px;font-weight:bold;">Falta só ativar sua conta:</p><a href="' +
          pixEsc(o.ativacao) +
          '" target="_blank" style="color:#2563eb;word-break:break-all;">Ativar minha conta</a><p style="margin:10px 0 0;font-size:13px;color:#64748b;word-break:break-all;">' +
          pixEsc(o.ativacao) +
          '</p></td></tr>'
        : '') +
      '<tr><td style="padding:24px 40px 32px;font-family:' +
      font +
      ';font-size:12px;color:#94a3b8;border-top:1px solid #e2e8f0;margin-top:16px;"><p style="margin:16px 0 0;">Dúvidas? Responda este e-mail ou chame no WhatsApp: <a href="https://wa.me/5518997425195" style="color:#2563eb;">wa.me/5518997425195</a><br>Educação SST LTDA — CNPJ 56.009.540/0001-90 — assinante@educacaosst.com.br</p></td></tr>' +
      '</table></td></tr></table></body></html>'
    )
  }

  var enviados = 0
  var falhas = 0
  var off = 0
  for (;;) {
    var pg
    try {
      pg = $app.findRecordsByFilter(
        'payments',
        "status = 'pending' && installments <= 1 && created > '" +
          cutoffMin +
          "' && created < '" +
          cutoffMax +
          "' && pix_reminder_sent_at = ''" +
          " && payment_message = 'TESTE_PIX_REMINDER'", // TEMP-SONDA: só o registro de teste
        '-created',
        200,
        off,
      )
    } catch (err) {
      console.error('[pix-lembrete] falha na busca: ' + err.message)
      return
    }
    for (var i = 0; i < pg.length; i++) {
      var pay = pg[i]

      // Dados do plano/produto: subscription_plans pelo plan_id (texto),
      // com fallback para product_type quando o plano não existir mais.
      var produto = String(pay.getString('product_type') || '')
      if (produto === 'subscription') {
        var planId = String(pay.getString('plan_id') || '').trim()
        if (planId) {
          try {
            var plan = $app.findRecordById('subscription_plans', planId)
            var planName = String(plan.getString('name') || '')
            if (planName) produto = 'Plano ' + planName
          } catch (_) {}
        }
      }

      // Dados do usuário.
      var userEmail = ''
      var userName = ''
      var userId = String(pay.getString('user') || '')
      if (userId) {
        try {
          var usr = $app.findRecordById('users', userId)
          userEmail = String(usr.getString('email') || '')
          userName = String(usr.getString('name') || '')
        } catch (_) {}
      }
      if (!userEmail) {
        console.error('[pix-lembrete] payment=' + pay.id + ' sem e-mail — pulado')
        continue
      }

      // Link de ativação: só quando a conta ainda não verificou o e-mail.
      var linkAtivacao = ''
      if (userId) {
        try {
          var usrV = $app.findRecordById('users', userId)
          if (!usrV.getBool('verified')) {
            var token = ''
            try {
              var sub = $app.findFirstRecordByFilter(
                'subscriptions',
                "user = '" + userId + "' && token != ''",
                '-created',
              )
              token = String(sub.getString('token') || '')
            } catch (_) {}
            if (!token) {
              // Sem subscription com token: gera um e grava em uma subscription
              // existente ou nova (mesma estratégia do resend_activation.js).
              token =
                $security.randomString(8) +
                '-' +
                $security.randomString(4) +
                '-' +
                $security.randomString(4) +
                '-' +
                $security.randomString(12)
              try {
                var sub2 = $app.findFirstRecordByFilter(
                  'subscriptions',
                  "user = '" + userId + "'",
                  '-created',
                )
                sub2.set('token', token)
                sub2.set('status', 'pending')
                $app.save(sub2)
              } catch (cErr) {
                try {
                  var subsCol = $app.findCollectionByNameOrId('subscriptions')
                  var newSub = new Record(subsCol)
                  newSub.set('user', userId)
                  newSub.set('status', 'pending')
                  newSub.set('token', token)
                  var planId2 = String(pay.getString('plan_id') || '').trim()
                  if (planId2) newSub.set('plan', planId2)
                  $app.save(newSub)
                } catch (cErr2) {
                  console.error(
                    '[pix-lembrete] falha ao criar subscription p/ ativação user=' +
                      userId +
                      ': ' +
                      cErr2.message,
                  )
                  token = ''
                }
              }
            }
            if (token) linkAtivacao = 'https://www.educacaosst.com.br/ativar?token=' + token
          }
        } catch (vErr) {
          console.error(
            '[pix-lembrete] falha ao checar verified user=' + userId + ': ' + vErr.message,
          )
        }
      }

      // Marca ANTES de enviar (1 e-mail por pagamento): falha na gravação do
      // flag é logada e o fluxo segue — sem reenvio em loop sem controle.
      try {
        pay.set('pix_reminder_sent_at', new Date().toISOString())
        $app.save(pay)
      } catch (flagErr) {
        console.error(
          '[pix-lembrete] falha ao gravar pix_reminder_sent_at payment=' +
            pay.id +
            ': ' +
            flagErr.message,
        )
        continue
      }

      // Envio Brevo (mesma chamada dos outros e-mails da plataforma).
      var okEnvio = false
      var erroEnvio = ''
      try {
        var res = $http.send({
          url: 'https://api.brevo.com/v3/smtp/email',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
          body: JSON.stringify({
            sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
            to: [{ email: userEmail, name: userName }],
            subject: 'Seu Pix está quase expirando — conclua sua assinatura',
            htmlContent: pixShell({
              nome: userName || 'aluno',
              valor: fmtBRL(pay.getFloat('amount')),
              produto: produto || 'seu plano',
              cta: 'https://www.educacaosst.com.br/assinar',
              ativacao: linkAtivacao,
            }),
          }),
          timeout: 20,
        })
        okEnvio = res.statusCode >= 200 && res.statusCode < 300
        if (!okEnvio) {
          erroEnvio =
            'Brevo HTTP ' +
            res.statusCode +
            (res.body
              ? ': ' + String.fromCharCode.apply(null, new Uint8Array(res.body)).substring(0, 200)
              : '')
        }
      } catch (envErr) {
        erroEnvio = envErr.message
      }

      pixLogar(userEmail, userName, okEnvio, userId, erroEnvio)
      if (okEnvio) {
        enviados++
        console.log('[pix-lembrete] lembrete enviado payment=' + pay.id + ' to=' + userEmail)
      } else {
        falhas++
        console.error(
          '[pix-lembrete] falha no envio payment=' + pay.id + ': ' + (erroEnvio || 'desconhecida'),
        )
      }
    }
    if (pg.length < 200) break
    off += 200
  }

  if (enviados > 0 || falhas > 0) {
    console.log('[pix-lembrete] enviados=' + enviados + ' falhas=' + falhas)
  }
})

// TEMP-SONDA: rotas de teste (sem auth) — REMOVER antes do commit.
routerAdd('GET', '/backend/v1/pix-reminder/test-setup', function (e) {
  var usersCol = $app.findCollectionByNameOrId('users')
  var userEmail = 'teste+temp@educacaosst.com.br'
  var u = null
  try {
    u = $app.findFirstRecordByFilter('users', "email = '" + userEmail + "'")
  } catch (_) {
    u = null
  }
  if (!u) {
    u = new Record(usersCol)
    u.set('email', userEmail)
    u.set('name', 'Teste Lembrete')
    u.set('password', 'TestePixLembrete123!')
    u.set('passwordConfirm', 'TestePixLembrete123!')
    u.set('verified', false)
    u.set('role', 'student')
    u.set('emailVisibility', true)
    $app.save(u)
  }
  var pay = new Record($app.findCollectionByNameOrId('payments'))
  pay.set('user', u.id)
  pay.set('amount', 149)
  pay.set('status', 'pending')
  pay.set('installments', 1)
  pay.set('product_type', 'subscription')
  pay.set('plan_id', '5hsz1fa0oc4xg9c')
  pay.set('billing_cycle', 'yearly')
  pay.set('payment_message', 'TESTE_PIX_REMINDER')
  $app.save(pay)
  return e.json(200, { user: u.id, payment: pay.id })
})

routerAdd('GET', '/backend/v1/pix-reminder/test-cleanup', function (e) {
  var userEmail = 'teste+temp@educacaosst.com.br'
  var u = null
  try {
    u = $app.findFirstRecordByFilter('users', "email = '" + userEmail + "'")
  } catch (_) {
    u = null
  }
  var apagados = 0
  if (u) {
    var grupos = [
      ['payments', "user = '" + u.id + "'"],
      ['email_logs', "user = '" + u.id + "'"],
      ['subscriptions', "user = '" + u.id + "'"],
    ]
    for (var g = 0; g < grupos.length; g++) {
      var recs = $app.findRecordsByFilter(grupos[g][0], grupos[g][1], '-created', 200, 0)
      for (var r = 0; r < recs.length; r++) {
        try {
          $app.delete(recs[r])
          apagados++
        } catch (dErr) {
          console.error('[pix-sonda] falha ao apagar ' + grupos[g][0] + ': ' + dErr.message)
        }
      }
    }
    $app.delete(u)
    apagados++
  }
  return e.json(200, { apagados: apagados })
})
