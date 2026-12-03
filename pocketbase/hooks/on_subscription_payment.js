// Ativação de assinatura quando um pagamento fica 'paid'.
//
// ANTI-DUPLICAÇÃO (v0.0.421): a confirmação ao comprador ("Pagamento Confirmado")
// e o aviso "Nova venda" ao admin são ENVIADOS APENAS pelo ipag_webhook.js
// (v0.0.420), que também grava os email_logs correspondentes. Este hook NÃO
// envia nenhum e-mail — ele só:
//   1. reflete plan_tier/subscription_billing no usuário;
//   2. ativa (ou cria) a assinatura;
//   3. sincroniza o contato na lista 7 da Brevo.
//
// REGRA (v0.0.416): este hook secundário NÃO é escritor da contract_end_date —
// a extensão do contrato é EXCLUSIVA do webhook iPag (pagamento confirmado),
// que cobre idempotência (alreadyPaid + guard claim) e a regra de renovação.
//
// CONVENÇÃO JSVM: toda a lógica fica INLINE dentro do callback.

onRecordAfterUpdateSuccess((e) => {
  var newStatus = e.record.getString('status')
  var oldStatus = e.record.original().getString('status')

  if (newStatus !== 'paid' || oldStatus === 'paid') return e.next()
  if (e.record.getString('product_type') !== 'subscription') return e.next()

  var planId = e.record.getString('plan_id')
  var billingCycle = e.record.getString('billing_cycle')
  var userId = e.record.getString('user')

  if (!userId) return e.next()

  var userEmail = ''
  var userName = ''

  try {
    var user = $app.findRecordById('users', userId)
    userEmail = user.getString('email')
    userName = user.getString('name')
  } catch (err) {
    console.error(
      '[on-subscription-payment] usuário não encontrado payment=' +
        e.record.id +
        ': ' +
        err.message,
    )
    return e.next()
  }

  if (!userEmail) return e.next()

  var planName = ''
  var tier = 'free'
  var planIdentified = false

  if (planId) {
    try {
      var plan = $app.findRecordById('subscription_plans', planId)
      planName = plan.getString('name')
      var planNameLower = planName.toLowerCase()
      var planPrice = plan.getFloat('price')
      if (planNameLower.indexOf('ouro') !== -1) {
        tier = 'ouro'
        planIdentified = true
      } else if (planNameLower.indexOf('prata') !== -1) {
        tier = 'prata'
        planIdentified = true
      } else if (planNameLower.indexOf('free') !== -1 || planPrice === 0) {
        tier = 'free'
        planIdentified = true
      } else {
        planIdentified = true
      }
    } catch (err) {
      planIdentified = false
    }
  }

  if (!planIdentified) {
    console.error(
      '[on-subscription-payment] plano não identificado — verificação manual necessária payment=' +
        e.record.id +
        ' userId=' +
        userId +
        ' planId=' +
        (planId || 'null'),
    )

    try {
      var failLogsCol = $app.findCollectionByNameOrId('email_logs')
      var failLogRecord = new Record(failLogsCol)
      failLogRecord.set('recipient_email', userEmail)
      failLogRecord.set('recipient_name', userName)
      failLogRecord.set('email_type', 'payment_confirmed')
      failLogRecord.set('sent', false)
      failLogRecord.set('error_message', 'plano não identificado - verificação manual necessária')
      failLogRecord.set('brevo_synced', false)
      failLogRecord.set('brevo_list_id', 0)
      failLogRecord.set('brevo_status', 0)
      failLogRecord.set('user', userId)
      $app.save(failLogRecord)
    } catch (logErr) {
      console.error(
        '[on-subscription-payment] falha ao gravar email_log do erro: ' + logErr.message,
      )
    }

    return e.next()
  }

  if (tier === 'free') {
    $app
      .logger()
      .info(
        'Free plan detected — skipping payment confirmed email and Brevo sync',
        'userId',
        userId,
        'planId',
        planId,
        'hook',
        'on_subscription_payment',
      )
    return e.next()
  }

  var apiKey = $secrets.get('BREVO_API_KEY')

  try {
    user.set('plan_tier', tier)
    user.set('subscription_billing', billingCycle || 'monthly')
    user.set('email_verificado', true)
    $app.save(user)
    try {
      // Busca assinatura pendente ou qualquer assinatura existente do usuário (permite upgrades de quem já tem assinatura)
      var subscription = null
      try {
        subscription = $app.findFirstRecordByFilter(
          'subscriptions',
          "user = '" + userId + "' && status = 'pending'",
        )
      } catch (_) {
        try {
          subscription = $app.findFirstRecordByFilter(
            'subscriptions',
            "user = '" + userId + "'",
            '-created',
          )
        } catch (_) {
          subscription = null
        }
      }

      if (subscription) {
        subscription.set('status', 'active')
        if (planId) {
          subscription.set('plan', planId)
        }
        $app.save(subscription)
      } else {
        // Se não existir nenhuma, cria novo registro em subscriptions
        var subsCol = $app.findCollectionByNameOrId('subscriptions')
        var newSub = new Record(subsCol)
        newSub.set('user', userId)
        newSub.set('status', 'active')
        if (planId) {
          newSub.set('plan', planId)
        }
        $app.save(newSub)
      }
    } catch (subErr) {
      console.error(
        '[on-subscription-payment] falha ao localizar/criar assinatura ativa payment=' +
          e.record.id +
          ': ' +
          subErr.message,
      )
    }

    $app
      .logger()
      .info(
        'Subscription activated',
        'userId',
        userId,
        'plan',
        planName,
        'tier',
        tier,
        'cycle',
        billingCycle,
      )

    // Sincronização de contato na lista 7 (marketing) — NÃO é e-mail de
    // confirmação; a confirmação ao comprador é exclusiva do ipag_webhook.js.
    if (apiKey && userEmail) {
      try {
        var contactRes = $http.send({
          url: 'https://api.brevo.com/v3/contacts',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
          body: JSON.stringify({
            email: userEmail,
            attributes: { NOME: userName, PLAN: planName },
            listIds: [7],
            updateEnabled: true,
          }),
          timeout: 30,
        })

        var brevoSynced = contactRes.statusCode >= 200 && contactRes.statusCode < 300
        if (!brevoSynced) {
          var cBody = contactRes.body
            ? String.fromCharCode.apply(null, new Uint8Array(contactRes.body))
            : 'unknown'
          $app
            .logger()
            .error(
              'Brevo List 7 sync failed on payment',
              'status',
              contactRes.statusCode,
              'body',
              cBody,
            )
        } else {
          $app.logger().info('Subscriber synced to Brevo List 7 on payment', 'email', userEmail)
        }
      } catch (err) {
        console.error(
          '[on-subscription-payment] falha no sync Brevo lista 7 payment=' +
            e.record.id +
            ': ' +
            err.message,
        )
      }
    }
  } catch (err) {
    console.error('[on-subscription-payment] falha na ativação da assinatura: ' + err.message)
  }

  return e.next()
}, 'payments')
