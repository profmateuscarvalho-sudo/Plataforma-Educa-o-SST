// ============================================================================
// AGENDA SST — e-mails automáticos da coleção "sst_agenda" (SÓ BACKEND).
// ----------------------------------------------------------------------------
// Mesmo caminho Brevo dos demais e-mails da plataforma ($http.send +
// $secrets.get('BREVO_API_KEY'), remetente assinante@), mesmo visual
// (shell + botão com fallback VML, igual ao artigo_submissao_emails.js) e
// registro no Log de E-mails (email_logs).
//
//   (a) ao CRIAR um registro com status "pendente" (sugestão de usuário):
//         - para mateus@educacaosst.com.br:
//           "Novo evento sugerido para a Agenda SST: [título]"
//           (data, cidade/online, link para /admin/agenda-sst)
//   (b) quando um registro PENDENTE vira PUBLICADO (update) e tem
//       submitted_by:
//         - para o usuário: "Seu evento foi publicado na Agenda SST"
//
// REGRAS rígidas do JSVM desta plataforma (respeitadas aqui):
//   - sem imports ($os etc.) e SEM declarações top-level visíveis dentro
//     dos callbacks: TODA a lógica (helpers, constantes) é declarada
//     DENTRO de cada callback, duplicada entre eles;
//   - falha de envio NUNCA bloqueia nem reverte a gravação: cada bloco de
//     e-mail/log vive num try/catch próprio que apenas console.error.
// ============================================================================

// --- (1) sst_agenda: e-mail ao EDITORIAL quando a sugestão é criada ---------
onRecordAfterCreateSuccess((e) => {
  try {
    var A1_FONT = 'Arial,Helvetica,sans-serif'
    var A1_SITE = 'https://www.educacaosst.com.br'
    var A1_LOGO = 'https://www.educacaosst.com.br/icon-192.png'

    // --- helpers inline (JSVM: nada de top-level fora do callback) --------
    function esc1(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
    }

    function button1(href, label) {
      var bg = '#facc15'
      var tc = '#0f172a'
      var safeHref = esc1(href || A1_SITE)
      var safeLabel = esc1(label || 'Acessar')
      var vml =
        '<!--[if mso]>' +
        '<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' +
        safeHref +
        '" style="height:52px;v-text-anchor:middle;width:280px;" arcsize="19%" stroke="f" fillcolor="' +
        bg +
        '">' +
        '<w:anchorlock />' +
        '<center style="color:' +
        tc +
        ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">' +
        safeLabel +
        '</center></v:roundrect><![endif]-->'
      var html =
        '<!--[if !mso]><!-->' +
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">' +
        '<tr><td align="center" bgcolor="' +
        bg +
        '" style="background-color:' +
        bg +
        ';border-radius:10px;">' +
        '<a href="' +
        safeHref +
        '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
        A1_FONT +
        ';font-size:17px;font-weight:bold;color:' +
        tc +
        ';text-decoration:none;border-radius:10px;mso-padding-alt:0;">' +
        safeLabel +
        '</a></td></tr></table><!--<![endif]-->'
      return vml + html
    }

    // shell visual = mesmo padrão do email_template_lib.js da plataforma
    function shell1(titulo) {
      return (
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
        '<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head>' +
        '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />' +
        '<meta name="viewport" content="width=device-width,initial-scale=1.0" />' +
        '<title>Educação SST</title></head>' +
        '<body style="margin:0;padding:0;background-color:#f1f5f9;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
        '<tr><td style="height:6px;background-color:#2E9E6D;font-size:0;line-height:0;">&nbsp;</td></tr>' +
        '<tr><td align="center" style="padding:32px 40px 8px;">' +
        '<img src="' +
        A1_LOGO +
        '" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;" />' +
        '<p style="margin:0;font-family:' +
        A1_FONT +
        ';font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:.4px;">Educação SST</p>' +
        '</td></tr>' +
        '<tr><td style="padding:16px 40px 36px;font-family:' +
        A1_FONT +
        ';font-size:16px;line-height:1.6;color:#334155;">' +
        '<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a;">' +
        titulo +
        '</h1>' +
        '$BODY$' +
        '</td></tr>' +
        '<tr><td style="padding:18px 40px;border-top:1px solid #e2e8f0;font-family:' +
        A1_FONT +
        ';font-size:13px;line-height:1.5;color:#64748b;">' +
        'Você recebeu este e-mail porque acompanha a Plataforma Educação SST.<br />' +
        '<a href="' +
        A1_SITE +
        '" style="color:#2E9E6D;text-decoration:none;">www.educacaosst.com.br</a>' +
        '</td></tr></table></td></tr></table></body></html>'
      )
    }

    function send1(destEmail, destNome, assunto, bodyInner, tituloShell) {
      var res = $http.send({
        url: 'https://api.brevo.com/v3/smtp/email',
        method: 'POST',
        headers: {
          'api-key': $secrets.get('BREVO_API_KEY'),
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
          to: [{ email: destEmail, name: destNome || destEmail }],
          subject: assunto,
          htmlContent: shell1(tituloShell).replace('$BODY$', bodyInner),
        }),
        timeout: 30,
      })
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error('Brevo HTTP ' + res.statusCode + ': ' + String(res.raw || '').slice(0, 300))
      }
      return res.statusCode
    }

    function logMail1(destEmail, destNome, tipo, assunto) {
      var col = $app.findCollectionByNameOrId('email_logs')
      var lg = new Record(col)
      lg.set('recipient_email', destEmail)
      lg.set('recipient_name', destNome || destEmail)
      lg.set('email_type', tipo)
      lg.set('sent', true)
      lg.set('sent_at', new Date().toISOString())
      $app.saveNoValidate(lg)
      return lg.id
    }

    // --- dados do evento ---------------------------------------------------
    var evTitulo = String(e.record.getString('title') || '').trim()
    var evStatus = String(e.record.getString('status') || '').trim()

    // Só notifica SUGESTÃO de usuário (status pendente). A semente e os
    // eventos criados pelo admin (publicado) não disparam e-mail.
    if (evStatus !== 'pendente') return e.next()

    function dataLegivel(iso) {
      var s = String(iso || '').trim()
      var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (!m) return s
      return m[3] + '/' + m[2] + '/' + m[1]
    }

    var evInicio = dataLegivel(String(e.record.getString('start_date') || ''))
    var evFim = String(e.record.getString('end_date') || '').trim()
    var evMode = String(e.record.getString('mode') || '').trim()
    var evCity = String(e.record.getString('city') || '').trim()
    var evUf = String(e.record.getString('uf') || '').trim()
    var evLink = String(e.record.getString('link') || '').trim()

    var onde = ''
    if (evMode === 'Online') {
      onde = 'Online'
    } else if (evCity || evUf) {
      onde = evCity + (evCity && evUf ? '/' + evUf : evUf)
    } else {
      onde = '(local não informado)'
    }
    var quando = evInicio + (evFim ? ' a ' + dataLegivel(evFim) : '')

    var body1 =
      '<p style="margin:0 0 14px;">Olá, Mateus! Um novo evento foi sugerido para a Agenda SST:</p>' +
      '<p style="margin:0 0 8px;"><strong>Evento:</strong> ' +
      esc1(evTitulo || '(sem título)') +
      '</p>' +
      '<p style="margin:0 0 8px;"><strong>Data:</strong> ' +
      esc1(quando) +
      '</p>' +
      '<p style="margin:0 0 22px;"><strong>Local:</strong> ' +
      esc1(onde) +
      (evLink ? '<br /><strong>Inscrição/informações:</strong> ' + esc1(evLink) : '') +
      '</p>' +
      '<p style="margin:0 0 22px;">' +
      button1(A1_SITE + '/admin/agenda-sst', 'Revisar no painel') +
      '</p>' +
      '<p style="margin:0;color:#64748b;font-size:14px;">Você pode publicar ou recusar o evento em <strong>/admin/agenda-sst</strong>.</p>'

    try {
      send1(
        'mateus@educacaosst.com.br',
        'Mateus de Carvalho',
        'Novo evento sugerido para a Agenda SST: ' + (evTitulo || '(sem título)'),
        body1,
        'Novo evento sugerido',
      )
    } catch (errMail1) {
      console.error(
        '[agenda-sst] falha ao enviar e-mail editorial: ' +
          (errMail1 && errMail1.message ? errMail1.message : errMail1),
      )
    }
    try {
      logMail1(
        'mateus@educacaosst.com.br',
        'Mateus de Carvalho',
        'agenda_sst_sugestao',
        'Novo evento sugerido para a Agenda SST: ' + (evTitulo || '(sem título)'),
      )
    } catch (errLog1) {
      console.error(
        '[agenda-sst] falha ao gravar email_logs (editorial): ' +
          (errLog1 && errLog1.message ? errLog1.message : errLog1),
      )
    }
  } catch (errGeral1) {
    console.error(
      '[agenda-sst] erro inesperado (create): ' +
        (errGeral1 && errGeral1.message ? errGeral1.message : errGeral1),
    )
  }
  return e.next()
}, 'sst_agenda')

// --- (2) sst_agenda: e-mail ao AUTOR quando pendente vira publicado ---------
onRecordAfterUpdateSuccess((e) => {
  try {
    // valor antigo vs novo — só dispara na transição pendente → publicado
    // (e.record.original() é a API correta nesta JSVM — padrão de
    // enviar_email_upgrade.js; recordOriginalCopy não existe aqui)
    var antes = ''
    try {
      antes = String(e.record.original().getString('status') || '').trim()
    } catch (_) {}
    var agora = String(e.record.getString('status') || '').trim()
    if (!agora || agora === antes) return e.next()
    if (antes !== 'pendente' || agora !== 'publicado') return e.next()

    var autorId = String(e.record.getString('submitted_by') || '').trim()
    if (!autorId) return e.next()

    var A2_FONT = 'Arial,Helvetica,sans-serif'
    var A2_SITE = 'https://www.educacaosst.com.br'
    var A2_LOGO = 'https://www.educacaosst.com.br/icon-192.png'

    function esc2(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
    }

    function button2(href, label) {
      var bg = '#facc15'
      var tc = '#0f172a'
      var safeHref = esc2(href || A2_SITE)
      var safeLabel = esc2(label || 'Acessar')
      var vml =
        '<!--[if mso]>' +
        '<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' +
        safeHref +
        '" style="height:52px;v-text-anchor:middle;width:280px;" arcsize="19%" stroke="f" fillcolor="' +
        bg +
        '">' +
        '<w:anchorlock />' +
        '<center style="color:' +
        tc +
        ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">' +
        safeLabel +
        '</center></v:roundrect><![endif]-->'
      var html =
        '<!--[if !mso]><!-->' +
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">' +
        '<tr><td align="center" bgcolor="' +
        bg +
        '" style="background-color:' +
        bg +
        ';border-radius:10px;">' +
        '<a href="' +
        safeHref +
        '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
        A2_FONT +
        ';font-size:17px;font-weight:bold;color:' +
        tc +
        ';text-decoration:none;border-radius:10px;mso-padding-alt:0;">' +
        safeLabel +
        '</a></td></tr></table><!--<![endif]-->'
      return vml + html
    }

    function shell2(titulo) {
      return (
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
        '<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head>' +
        '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />' +
        '<meta name="viewport" content="width=device-width,initial-scale=1.0" />' +
        '<title>Educação SST</title></head>' +
        '<body style="margin:0;padding:0;background-color:#f1f5f9;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
        '<tr><td style="height:6px;background-color:#2E9E6D;font-size:0;line-height:0;">&nbsp;</td></tr>' +
        '<tr><td align="center" style="padding:32px 40px 8px;">' +
        '<img src="' +
        A2_LOGO +
        '" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;" />' +
        '<p style="margin:0;font-family:' +
        A2_FONT +
        ';font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:.4px;">Educação SST</p>' +
        '</td></tr>' +
        '<tr><td style="padding:16px 40px 36px;font-family:' +
        A2_FONT +
        ';font-size:16px;line-height:1.6;color:#334155;">' +
        '<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a;">' +
        titulo +
        '</h1>' +
        '$BODY$' +
        '</td></tr>' +
        '<tr><td style="padding:18px 40px;border-top:1px solid #e2e8f0;font-family:' +
        A2_FONT +
        ';font-size:13px;line-height:1.5;color:#64748b;">' +
        'Você recebeu este e-mail porque sugeriu um evento na Plataforma Educação SST.<br />' +
        '<a href="' +
        A2_SITE +
        '" style="color:#2E9E6D;text-decoration:none;">www.educacaosst.com.br</a>' +
        '</td></tr></table></td></tr></table></body></html>'
      )
    }

    function send2(destEmail, destNome, assunto, bodyInner, tituloShell) {
      var res = $http.send({
        url: 'https://api.brevo.com/v3/smtp/email',
        method: 'POST',
        headers: {
          'api-key': $secrets.get('BREVO_API_KEY'),
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'Educação SST', email: 'assinante@educacaosst.com.br' },
          to: [{ email: destEmail, name: destNome || destEmail }],
          subject: assunto,
          htmlContent: shell2(tituloShell).replace('$BODY$', bodyInner),
        }),
        timeout: 30,
      })
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error('Brevo HTTP ' + res.statusCode + ': ' + String(res.raw || '').slice(0, 300))
      }
      return res.statusCode
    }

    function logMail2(destEmail, destNome, tipo, assunto) {
      var col = $app.findCollectionByNameOrId('email_logs')
      var lg = new Record(col)
      lg.set('recipient_email', destEmail)
      lg.set('recipient_name', destNome || destEmail)
      lg.set('email_type', tipo)
      lg.set('sent', true)
      lg.set('sent_at', new Date().toISOString())
      $app.saveNoValidate(lg)
      return lg.id
    }

    var evTitulo = String(e.record.getString('title') || '').trim()

    var autorNome = ''
    var autorEmail = ''
    try {
      var autor = $app.findRecordById('users', autorId)
      autorNome = String(autor.getString('name') || '').trim()
      autorEmail = String(autor.getString('email') || '').trim()
    } catch (errAutor) {
      console.error(
        '[agenda-sst] usuário autor não encontrado (' +
          autorId +
          '): ' +
          (errAutor && errAutor.message ? errAutor.message : errAutor),
      )
    }

    if (!autorEmail) return e.next()

    var body2 =
      '<p style="margin:0 0 14px;">Olá, ' +
      esc2(autorNome || 'tudo bem?') +
      '!</p>' +
      '<p style="margin:0 0 14px;">Boa notícia: o evento <strong>' +
      esc2(evTitulo || '') +
      '</strong> que você sugeriu foi <strong>publicado na Agenda SST</strong>.</p>' +
      '<p style="margin:0 0 22px;">' +
      button2(A2_SITE + '/plataforma/agenda', 'Ver a Agenda SST') +
      '</p>' +
      '<p style="margin:0;color:#64748b;font-size:14px;">Obrigado por ajudar a manter o calendário de SST do setor sempre atualizado!</p>'

    try {
      send2(
        autorEmail,
        autorNome,
        'Seu evento foi publicado na Agenda SST',
        body2,
        'Evento publicado',
      )
    } catch (errMail2) {
      console.error(
        '[agenda-sst] falha ao enviar confirmação ao autor ' +
          autorEmail +
          ': ' +
          (errMail2 && errMail2.message ? errMail2.message : errMail2),
      )
    }
    try {
      logMail2(
        autorEmail,
        autorNome,
        'agenda_sst_publicado',
        'Seu evento foi publicado na Agenda SST',
      )
    } catch (errLog2) {
      console.error(
        '[agenda-sst] falha ao gravar email_logs (autor): ' +
          (errLog2 && errLog2.message ? errLog2.message : errLog2),
      )
    }
  } catch (errGeral2) {
    console.error(
      '[agenda-sst] erro inesperado (update): ' +
        (errGeral2 && errGeral2.message ? errGeral2.message : errGeral2),
    )
  }
  return e.next()
}, 'sst_agenda')
