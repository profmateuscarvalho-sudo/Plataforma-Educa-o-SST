// VENDAS — aviso "Nova venda" ao admin (mateus@educacaosst.com.br) para
// pagamentos de MENTORIA confirmados.
//
// DIVISÃO DE E-MAILS (anti-duplicação, v0.0.421):
//  - Confirmação ao COMPRADOR: só o ipag_webhook.js envia (assinatura, revista,
//    curso e mentoria) — este hook NÃO envia confirmação ao comprador.
//  - "Nova venda" ao admin: o ipag_webhook.js cobre assinatura e revista; este
//    hook cobre MENTORIA (o webhook iPag não tem bloco de mentoria e mentoria
//    paga pode não passar por ele — este é o único caminho garantido).
//  - Curso avulso: confirmado pelo webhook; "Nova venda" tratada no webhook.
//
// IDEMPOTÊNCIA: procura em email_logs um registro email_type='sale_alert'
// criado depois do pagamento (o webhook grava sale_alert para assinatura/
// revista; aqui gravamos o nosso para mentoria). Se já existir, não envia.
//
// DADOS EXTRAS: o aviso ao admin inclui mentor e horários escolhidos — não
// existe segundo e-mail para a mesma compra.
//
// CONVENÇÃO JSVM: toda a lógica fica INLINE dentro de cada callback — funções
// e consts de top-level não são visíveis dentro dos callbacks da JSVM
// (Hook scoping error: declaração top-level referenciada dentro de callback).

onRecordAfterCreateSuccess((e) => {
  try {
    var rec = e.record
    if (rec.get('product_type') !== 'mentorship' || rec.get('status') !== 'paid') {
      return
    }

    var paymentId = rec.id
    var userId = rec.get('user')
    var amount = rec.get('amount')
    var mentorshipId = rec.get('mentorship_id')
    var selectedSlots = rec.get('selected_slots')

    // Idempotência: já existe aviso de nova venda para este payment?
    var paymentCreated = ''
    try {
      var paymentRec = $app.findRecordById('payments', paymentId)
      paymentCreated = String(paymentRec.getString('created') || '')
    } catch (_) {
      paymentCreated = ''
    }
    var filter =
      "email_type = 'sale_alert' && user = '" +
      userId +
      "'" +
      (paymentCreated ? " && created >= '" + paymentCreated + "'" : '')
    var existing = []
    try {
      existing = $app.findRecordsByFilter('email_logs', filter, '', 1, 0)
    } catch (findErr) {
      existing = []
    }
    if (existing && existing.length > 0) {
      console.log('[mentorship-payment] nova venda já avisada para payment=' + paymentId)
      return
    }

    // Nome/e-mail do comprador
    var userName = ''
    var userEmail = ''
    try {
      var user = $app.findRecordById('users', userId)
      userName = String(user.get('name') || '')
      userEmail = String(user.email() || '')
    } catch (uErr) {
      console.error('[mentorship-payment] usuário não encontrado: ' + userId)
      return
    }

    // Dados da mentoria: título + mentor
    var mentorshipTitle = ''
    var mentorName = ''
    try {
      var mRec = mentorshipId ? $app.findRecordById('mentorships', mentorshipId) : null
      if (mRec) {
        mentorshipTitle = String(mRec.get('title') || '')
        var mentorRel = String(mRec.get('mentor') || '')
        if (mentorRel) {
          try {
            mentorName = String($app.findRecordById('mentors', mentorRel).get('name') || '')
          } catch (_) {
            mentorName = String(mRec.get('mentor_name') || '')
          }
        } else {
          mentorName = String(mRec.get('mentor_name') || '')
        }
      }
    } catch (mErr) {
      mentorshipTitle = ''
      mentorName = ''
    }

    // Horários escolhidos (selected_slots: [{date, time}, ...])
    var slotsTxt = ''
    if (selectedSlots && selectedSlots.length) {
      var parts = []
      for (var i = 0; i < selectedSlots.length; i++) {
        parts.push(String(selectedSlots[i].date || '') + ' ' + String(selectedSlots[i].time || ''))
      }
      slotsTxt = parts.join(', ')
    }

    var brevoKey = String($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()
    if (!brevoKey) {
      console.error('[mentorship-payment] BREVO_API_KEY ausente — aviso não enviado')
      return
    }

    var formapg = 'não informada'
    var html =
      '<p>Nova venda confirmada na plataforma Educação SST.</p>' +
      '<p><strong>Comprador:</strong> ' +
      (userName || '—') +
      ' (' +
      (userEmail || 'e-mail indisponível') +
      ')</p>' +
      '<p><strong>Produto:</strong> Mentoria' +
      (mentorshipTitle ? ' — ' + mentorshipTitle : '') +
      '</p>' +
      '<p><strong>Valor:</strong> R$ ' +
      Number(amount || 0).toFixed(2) +
      '</p>' +
      '<p><strong>Forma de pagamento:</strong> ' +
      formapg +
      '</p>' +
      (mentorName ? '<p><strong>Mentor:</strong> ' + mentorName + '</p>' : '') +
      (slotsTxt ? '<p><strong>Horários escolhidos:</strong> ' + slotsTxt + '</p>' : '') +
      '<p>Painel Vendas: https://www.educacaosst.com.br/admin/vendas</p>'

    try {
      var res = $http.send({
        url: 'https://api.brevo.com/v3/smtp/email',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': brevoKey,
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
          to: [{ email: ADMIN_SALE_EMAIL, name: 'Equipe Educação SST' }],
          subject:
            'Nova venda — Mentoria' +
            (mentorshipTitle ? ' (' + mentorshipTitle + ')' : '') +
            ' (Educação SST)',
          htmlContent: html,
        }),
        timeout: 30,
      })
      var sent = res.statusCode >= 200 && res.statusCode < 300

      var logCol = $app.findCollectionByNameOrId('email_logs')
      var log = new Record(logCol)
      log.set('recipient_email', ADMIN_SALE_EMAIL)
      log.set('recipient_name', 'Equipe Educação SST')
      log.set('email_type', 'sale_alert')
      log.set('sent', sent)
      log.set('sent_at', sent ? new Date().toISOString() : null)
      log.set('user', userId)
      log.set('error_message', sent ? '' : 'HTTP ' + res.statusCode)
      $app.save(log)

      console.log(
        '[mentorship-payment] aviso de nova venda ' +
          (sent ? 'enviado' : 'falhou (HTTP ' + res.statusCode + ')') +
          ' para payment=' +
          paymentId,
      )
    } catch (sendErr) {
      console.error('[mentorship-payment] erro ao enviar aviso: ' + sendErr.message)
      try {
        var logCol2 = $app.findCollectionByNameOrId('email_logs')
        var log2 = new Record(logCol2)
        log2.set('recipient_email', ADMIN_SALE_EMAIL)
        log2.set('recipient_name', 'Equipe Educação SST')
        log2.set('email_type', 'sale_alert')
        log2.set('sent', false)
        log2.set('error_message', 'exceção: ' + sendErr.message)
        log2.set('user', userId)
        $app.save(log2)
      } catch (_) {}
    }
  } finally {
    e.next()
  }
}, 'payments')

onRecordAfterUpdateSuccess((e) => {
  var ADMIN_SALE_EMAIL = 'mateus@educacaosst.com.br' // inline por callback (JSVM)
  try {
    var rec2 = e.record
    if (rec2.get('product_type') !== 'mentorship') return
    if (rec2.get('status') !== 'paid') return
    // Só dispara quando a atualização MUDOU o status para 'paid' (não em
    // atualizações de um registro que já estava 'paid' — e a idempotência por
    // email_logs cobre os casos restantes, como webhook repetido).
    var original = e.record.original()
    if (original && original.get('status') === 'paid') return

    var paymentId2 = rec2.id
    var userId2 = rec2.get('user')
    var amount2 = rec2.get('amount')
    var mentorshipId2 = rec2.get('mentorship_id')
    var selectedSlots2 = rec2.get('selected_slots')

    // Idempotência: já existe aviso de nova venda para este payment?
    var paymentCreated2 = ''
    try {
      var paymentRec2 = $app.findRecordById('payments', paymentId2)
      paymentCreated2 = String(paymentRec2.getString('created') || '')
    } catch (_) {
      paymentCreated2 = ''
    }
    var filter2 =
      "email_type = 'sale_alert' && user = '" +
      userId2 +
      "'" +
      (paymentCreated2 ? " && created >= '" + paymentCreated2 + "'" : '')
    var existing2 = []
    try {
      existing2 = $app.findRecordsByFilter('email_logs', filter2, '', 1, 0)
    } catch (findErr2) {
      existing2 = []
    }
    if (existing2 && existing2.length > 0) {
      console.log('[mentorship-payment] nova venda já avisada para payment=' + paymentId2)
      return
    }

    var userName2 = ''
    var userEmail2 = ''
    try {
      var user2 = $app.findRecordById('users', userId2)
      userName2 = String(user2.get('name') || '')
      userEmail2 = String(user2.email() || '')
    } catch (uErr2) {
      console.error('[mentorship-payment] usuário não encontrado: ' + userId2)
      return
    }

    var mentorshipTitle2 = ''
    var mentorName2 = ''
    try {
      var mRec2 = mentorshipId2 ? $app.findRecordById('mentorships', mentorshipId2) : null
      if (mRec2) {
        mentorshipTitle2 = String(mRec2.get('title') || '')
        var mentorRel2 = String(mRec2.get('mentor') || '')
        if (mentorRel2) {
          try {
            mentorName2 = String($app.findRecordById('mentors', mentorRel2).get('name') || '')
          } catch (_) {
            mentorName2 = String(mRec2.get('mentor_name') || '')
          }
        } else {
          mentorName2 = String(mRec2.get('mentor_name') || '')
        }
      }
    } catch (mErr2) {
      mentorshipTitle2 = ''
      mentorName2 = ''
    }

    var slotsTxt2 = ''
    if (selectedSlots2 && selectedSlots2.length) {
      var parts2 = []
      for (var j = 0; j < selectedSlots2.length; j++) {
        parts2.push(
          String(selectedSlots2[j].date || '') + ' ' + String(selectedSlots2[j].time || ''),
        )
      }
      slotsTxt2 = parts2.join(', ')
    }

    var brevoKey2 = String(
      $secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '',
    ).trim()
    if (!brevoKey2) {
      console.error('[mentorship-payment] BREVO_API_KEY ausente — aviso não enviado')
      return
    }

    var formapg2 = 'não informada'
    var html2 =
      '<p>Nova venda confirmada na plataforma Educação SST.</p>' +
      '<p><strong>Comprador:</strong> ' +
      (userName2 || '—') +
      ' (' +
      (userEmail2 || 'e-mail indisponível') +
      ')</p>' +
      '<p><strong>Produto:</strong> Mentoria' +
      (mentorshipTitle2 ? ' — ' + mentorshipTitle2 : '') +
      '</p>' +
      '<p><strong>Valor:</strong> R$ ' +
      Number(amount2 || 0).toFixed(2) +
      '</p>' +
      '<p><strong>Forma de pagamento:</strong> ' +
      formapg2 +
      '</p>' +
      (mentorName2 ? '<p><strong>Mentor:</strong> ' + mentorName2 + '</p>' : '') +
      (slotsTxt2 ? '<p><strong>Horários escolhidos:</strong> ' + slotsTxt2 + '</p>' : '') +
      '<p>Painel Vendas: https://www.educacaosst.com.br/admin/vendas</p>'

    try {
      var res3 = $http.send({
        url: 'https://api.brevo.com/v3/smtp/email',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': brevoKey2,
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
          to: [{ email: ADMIN_SALE_EMAIL, name: 'Equipe Educação SST' }],
          subject:
            'Nova venda — Mentoria' +
            (mentorshipTitle2 ? ' (' + mentorshipTitle2 + ')' : '') +
            ' (Educação SST)',
          htmlContent: html2,
        }),
        timeout: 30,
      })
      var sent2 = res3.statusCode >= 200 && res3.statusCode < 300

      var logCol3 = $app.findCollectionByNameOrId('email_logs')
      var log3 = new Record(logCol3)
      log3.set('recipient_email', ADMIN_SALE_EMAIL)
      log3.set('recipient_name', 'Equipe Educação SST')
      log3.set('email_type', 'sale_alert')
      log3.set('sent', sent2)
      log3.set('sent_at', sent2 ? new Date().toISOString() : null)
      log3.set('user', userId2)
      log3.set('error_message', sent2 ? '' : 'HTTP ' + res3.statusCode)
      $app.save(log3)

      console.log(
        '[mentorship-payment] aviso de nova venda ' +
          (sent2 ? 'enviado' : 'falhou (HTTP ' + res3.statusCode + ')') +
          ' para payment=' +
          paymentId2,
      )
    } catch (sendErr2) {
      console.error('[mentorship-payment] erro ao enviar aviso: ' + sendErr2.message)
      try {
        var logCol4 = $app.findCollectionByNameOrId('email_logs')
        var log4 = new Record(logCol4)
        log4.set('recipient_email', ADMIN_SALE_EMAIL)
        log4.set('recipient_name', 'Equipe Educação SST')
        log4.set('email_type', 'sale_alert')
        log4.set('sent', false)
        log4.set('error_message', 'exceção: ' + sendErr2.message)
        log4.set('user', userId2)
        $app.save(log4)
      } catch (_) {}
    }
  } finally {
    e.next()
  }
}, 'payments')
