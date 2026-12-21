onRecordAfterUpdateSuccess((e) => {
  var newVerified = e.record.getBool('verified')
  var oldVerified = e.record.original().getBool('verified')

  if (newVerified && !oldVerified) {
    try {
      var userRecord = $app.findRecordById('users', e.record.id)
      if (!userRecord.getBool('email_verificado')) {
        userRecord.set('email_verificado', true)
        $app.saveNoValidate(userRecord)
        $app.logger().info('email_verificado set to true', 'userId', e.record.id)
      }
    } catch (err) {
      $app
        .logger()
        .error('Failed to set email_verificado', 'error', err.message, 'userId', e.record.id)
    }

    try {
      var subscription = null
      try {
        subscription = $app.findFirstRecordByFilter(
          'subscriptions',
          "user = '" + e.record.id + "' && status = 'pending'",
        )
      } catch (_) {}

      if (subscription) {
        var planId = subscription.getString('plan')
        var isFreePlan = false
        var planName = ''

        if (planId) {
          try {
            var plan = $app.findRecordById('subscription_plans', planId)
            planName = plan.getString('name')
            var planPrice = plan.getNum('price')
            isFreePlan = planName.toLowerCase().indexOf('free') !== -1 || planPrice === 0
          } catch (_) {}
        }

        if (isFreePlan) {
          subscription.set('status', 'active')
          $app.save(subscription)

          var userForPlan = $app.findRecordById('users', e.record.id)
          var planNameLower = planName.toLowerCase()
          var tier = 'free'
          if (planNameLower.indexOf('ouro') !== -1) {
            tier = 'ouro'
          } else if (planNameLower.indexOf('prata') !== -1) {
            tier = 'prata'
          }

          if (userForPlan.getString('plan_tier') !== tier) {
            userForPlan.set('plan_tier', tier)
          }

          // REGRA (v0.0.416): este hook NUNCA grava contract_end_date — nem em
          // Free (era o bug das 102 contas Free com data de contrato) nem em
          // pago. Ativação de plano pago tem data EXCLUSIVA do webhook iPag
          // (pagamento confirmado); Free fica SEM data.
          userForPlan.set('contract_end_date', '')
          $app.saveNoValidate(userForPlan)

          $app
            .logger()
            .info(
              'Free subscription activated on email verification',
              'userId',
              e.record.id,
              'plan',
              planName,
              'tier',
              tier,
            )

          $app
            .logger()
            .info(
              'Free subscription activated on email verification (no duplicate email log)',
              'userId',
              e.record.id,
              'subscriptionId',
              subscription.id,
            )
        }
      }
    } catch (err) {
      $app
        .logger()
        .error(
          'Failed to activate subscription on email verification',
          'error',
          err.message,
          'userId',
          e.record.id,
        )
    }

    // ------------------------------------------------------------------
    // EMPRESAS PARCEIRAS (migração 0214): e-mail confirmado + domínio EXATO
    // da empresa ativa com contrato vigente = entra no plano da empresa
    // (partner_company + plan_tier + contract_end_date do contrato), SEM
    // NUNCA REBAIXAR quem já tem plano maior ou data maior. seats lotados:
    // fica sem vínculo (Free) E dispara o aviso de vagas lotadas ao dono
    // (Brevo + email_logs, um aviso por usuário).
    // Tudo INLINE: JSVM não referencia declarações top-level nos callbacks.
    // ------------------------------------------------------------------
    try {
      var userParceiro = $app.findRecordById('users', e.record.id)
      var emailVerif = String(userParceiro.getString('email') || '').toLowerCase()
      var posArroba = emailVerif.lastIndexOf('@')
      if (posArroba > 0) {
        var domUsuarioVerif = emailVerif.slice(posArroba + 1)
        if (domUsuarioVerif) {
          var empresasCand = $app.findRecordsByFilter(
            'partner_companies',
            'active = true',
            '-created',
            500,
            0,
          )
          var hojeParc = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
          for (var ec = 0; ec < empresasCand.length; ec++) {
            var empCand = empresasCand[ec]
            var contratoEmp = String(empCand.getString('contract_end_date') || '')
              .trim()
              .slice(0, 10)
            if (!contratoEmp || contratoEmp < hojeParc) continue

            var domsEmp = String(empCand.getString('domains') || '')
              .toLowerCase()
              .split(',')
            var casa = false
            for (var de = 0; de < domsEmp.length; de++) {
              if (
                String(domsEmp[de] || '')
                  .trim()
                  .replace(/^@+/, '') === domUsuarioVerif
              ) {
                casa = true
                break
              }
            }
            if (!casa) continue

            // Já vinculado a esta empresa: nada a fazer (idempotência).
            if (String(userParceiro.getString('partner_company') || '') === empCand.id) break

            // NUNCA REBAIXA: Ouro vigente mantém; data individual maior também.
            var tierU = String(userParceiro.getString('plan_tier') || '').toLowerCase()
            var fimU = String(userParceiro.getString('contract_end_date') || '')
              .trim()
              .slice(0, 10)
            var ativoU = fimU !== '' && fimU >= hojeParc
            if (ativoU && tierU === 'ouro') break
            if (ativoU && empCand.getString('plan_tier') !== 'ouro' && fimU > contratoEmp) break

            // seats: 0 = ilimitado; lotado = não vincula (fica como está).
            var seatsEmp = Math.floor(Number(empCand.getFloat('seats') || 0))
            if (seatsEmp > 0) {
              var usados = 0
              var offParc = 0
              for (;;) {
                var pgParc = $app.findRecordsByFilter(
                  'users',
                  'partner_company = {:emp}',
                  '-created',
                  200,
                  offParc,
                  { emp: empCand.id },
                )
                usados += pgParc.length
                if (pgParc.length < 200) break
                offParc += 200
              }
              if (usados >= seatsEmp) {
                // Vagas lotadas: o funcionário fica SEM vínculo (Free) e o
                // dono recebe o aviso (Brevo + email_logs), UM e-mail por
                // usuário — dedupe em memória por processo (mesma mecânica
                // da liberação em lote).
                var chaveParc = 'partner_vagas:' + userParceiro.id
                var jaAvisouParc = false
                try {
                  jaAvisouParc = !!$app.store().get(chaveParc)
                } catch (_) {}
                if (!jaAvisouParc) {
                  try {
                    $app.store().set(chaveParc, 1)
                  } catch (_) {}
                  var apiKeyParc = (
                    $secrets.get('BREVO_API_KEY') ||
                    $os.getenv('BREVO_API_KEY') ||
                    ''
                  ).trim()
                  var textoParc =
                    'Empresa ' +
                    String(empCand.getString('name') || '') +
                    ' atingiu o limite de ' +
                    seatsEmp +
                    ' vagas — ' +
                    String(userParceiro.getString('name') || '') +
                    ' (' +
                    emailVerif +
                    ') ficou no Free'
                  var okParc = false
                  var erroParc = ''
                  if (apiKeyParc) {
                    try {
                      var resParc = $http.send({
                        url: 'https://api.brevo.com/v3/smtp/email',
                        method: 'POST',
                        headers: {
                          'api-key': apiKeyParc,
                          'Content-Type': 'application/json',
                          Accept: 'application/json',
                        },
                        body: JSON.stringify({
                          sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
                          to: [{ email: 'mateus@educacaosst.com.br', name: 'Mateus' }],
                          subject:
                            'Limite de vagas atingido — ' + String(empCand.getString('name') || ''),
                          htmlContent:
                            '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8" /></head><body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;"><div style="padding:32px 12px;"><div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;"><div style="height:6px;background-color:#E8792B;font-size:0;line-height:0;">&nbsp;</div><div style="padding:28px 40px;"><p style="margin:0 0 16px;font-size:16px;line-height:26px;color:#334155;">' +
                            textoParc +
                            '</p></div></div></div></body></html>',
                        }),
                        timeout: 20,
                      })
                      okParc = resParc.statusCode >= 200 && resParc.statusCode < 300
                      if (!okParc) erroParc = 'Brevo HTTP ' + resParc.statusCode
                    } catch (envParc) {
                      erroParc = envParc && envParc.message ? envParc.message : 'erro desconhecido'
                    }
                  } else {
                    erroParc = 'BREVO_API_KEY ausente'
                  }
                  try {
                    var colLogParc = $app.findCollectionByNameOrId('email_logs')
                    var recLogParc = new Record(colLogParc)
                    recLogParc.set('recipient_email', 'mateus@educacaosst.com.br')
                    recLogParc.set('recipient_name', 'Mateus')
                    recLogParc.set('email_type', 'partner_notice')
                    recLogParc.set('sent', !!okParc)
                    if (okParc) recLogParc.set('sent_at', new Date().toISOString())
                    recLogParc.set('error_message', okParc ? '' : erroParc)
                    $app.save(recLogParc)
                  } catch (lgParc) {
                    console.error(
                      '[empresas] falha ao gravar email_logs: ' + (lgParc && lgParc.message),
                    )
                  }
                }
                break // sem vaga: permanece como está (Free)
              }
            }

            userParceiro.set('partner_company', empCand.id)
            userParceiro.set('plan_tier', String(empCand.getString('plan_tier') || 'prata'))
            // Upgrade prata→ouro com data individual maior: mantém a MAIOR data.
            var dataFinal = contratoEmp
            if (ativoU && fimU > contratoEmp) dataFinal = fimU
            userParceiro.set('contract_end_date', dataFinal)
            $app.saveNoValidate(userParceiro)
            try {
              $app.store().remove('access:' + userParceiro.id)
            } catch (_) {}
            $app
              .logger()
              .info(
                '[empresas] usuário vinculado via e-mail confirmado',
                'userId',
                userParceiro.id,
                'empresa',
                empCand.id,
                'tier',
                String(empCand.getString('plan_tier') || 'prata'),
                'until',
                dataFinal,
              )
            break
          }
        }
      }
    } catch (errParc) {
      $app
        .logger()
        .error(
          '[empresas] falha na liberação por e-mail confirmado',
          'error',
          errParc && errParc.message ? errParc.message : errParc,
          'userId',
          e.record.id,
        )
    }
  }

  return e.next()
}, 'users')
