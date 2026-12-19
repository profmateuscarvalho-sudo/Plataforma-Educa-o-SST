// ============================================================================
// Submissão de artigo pelo Hub — PASSO 1 (SÓ BACKEND).
// ----------------------------------------------------------------------------
// E-mails da coleção "articles" (fluxo do /submeter-artigo), MESMO caminho
// Brevo dos demais e-mails da plataforma ($http.send +
// $secrets.get('BREVO_API_KEY'), remetente assinante@), mesmo visual
// (shell + botão com fallback VML, igual ao columnist_emails.js) e registro
// no Log de E-mails (email_logs).
//
//   (a) ao CRIAR um article:
//         - para mateus@educacaosst.com.br: "Novo artigo enviado: [título]"
//           (autor, tema e link para /admin/revistas/artigos)
//         - para o autor: "Recebemos seu artigo"
//   (b) quando articles.status muda:
//         - approved → "Seu artigo foi aprovado"
//         - rejected → "Seu artigo não foi selecionado desta vez"
//           (inclui editorial_comments se houver)
//
// professional_connections continua SEM e-mail (fora deste hook).
//
// REGRAS rígidas do JSVM desta plataforma (respeitadas aqui):
//   - sem imports ($os etc.) e SEM declarações top-level visíveis dentro
//     dos callbacks: TODA a lógica (helpers, constantes) é declarada
//     DENTRO de cada callback, duplicada entre eles;
//   - falha de envio NUNCA bloqueia nem reverte a gravação: cada bloco de
//     e-mail/log vive num try/catch próprio que apenas console.error.
// ============================================================================

// --- (1) articles: e-mails ao CRIAR ----------------------------------------
onRecordAfterCreateSuccess((e) => {
  try {
    var C1_FONT = 'Arial,Helvetica,sans-serif'
    var C1_SITE = 'https://www.educacaosst.com.br'
    var C1_LOGO = 'https://www.educacaosst.com.br/icon-192.png'

    // --- helpers inline (JSVM: nada de top-level fora do callback) --------
    function esc(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
    }

    function button(href, label) {
      var bg = '#facc15'
      var tc = '#0f172a'
      var safeHref = esc(href || C1_SITE)
      var safeLabel = esc(label || 'Acessar')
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
        C1_FONT +
        ';font-size:17px;font-weight:bold;color:' +
        tc +
        ';text-decoration:none;border-radius:10px;mso-padding-alt:0;">' +
        safeLabel +
        '</a></td></tr></table><!--<![endif]-->'
      return vml + html
    }

    // shell visual = mesmo padrão do email_template_lib.js da plataforma
    function shell(titulo) {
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
        C1_LOGO +
        '" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;" />' +
        '<p style="margin:0;font-family:' +
        C1_FONT +
        ';font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:.4px;">Educação SST</p>' +
        '</td></tr>' +
        '<tr><td style="padding:16px 40px 36px;font-family:' +
        C1_FONT +
        ';font-size:16px;line-height:1.6;color:#334155;">' +
        '<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a;">' +
        titulo +
        '</h1>' +
        '$BODY$' +
        '</td></tr>' +
        '<tr><td style="padding:18px 40px;border-top:1px solid #e2e8f0;font-family:' +
        C1_FONT +
        ';font-size:13px;line-height:1.5;color:#64748b;">' +
        'Você recebeu este e-mail porque acompanha a Plataforma Educação SST.<br />' +
        '<a href="' +
        C1_SITE +
        '" style="color:#2E9E6D;text-decoration:none;">www.educacaosst.com.br</a>' +
        '</td></tr></table></td></tr></table></body></html>'
      )
    }

    // envia via Brevo (MESMO caminho dos outros e-mails da plataforma)
    function send(destEmail, destNome, assunto, bodyInner, tituloShell) {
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
          htmlContent: shell(tituloShell).replace('$BODY$', bodyInner),
        }),
        timeout: 30,
      })
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error('Brevo HTTP ' + res.statusCode + ': ' + String(res.raw || '').slice(0, 300))
      }
      return res.statusCode
    }

    // registro no Log de E-mails (email_logs)
    function logMail(destEmail, destNome, tipo, assunto) {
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

    // --- dados do artigo e do autor ---------------------------------------
    var artTitulo = String(e.record.getString('title') || '').trim()
    var artTheme = String(e.record.getString('theme') || '').trim()
    var artThemeOther = String(e.record.getString('theme_other') || '').trim()
    var autorNome = ''
    var autorEmail = ''
    try {
      var autor = $app.findRecordById('authors', e.record.getString('author'))
      autorNome = String(autor.getString('name') || '').trim()
      autorEmail = String(autor.getString('email') || '').trim()
    } catch (errAutor) {
      console.error(
        '[artigo-submissao] autor não encontrado para artigo ' +
          String(e.record.id || '') +
          ': ' +
          (errAutor && errAutor.message ? errAutor.message : errAutor),
      )
    }

    var temaExibido = artTheme === 'Outro' && artThemeOther ? artThemeOther : artTheme

    // --- e-mail para o Mateus (equipe editorial) --------------------------
    var mailMateus =
      '<p style="margin:0 0 14px;">Olá, Mateus! Um novo artigo foi enviado pela plataforma:</p>' +
      '<p style="margin:0 0 8px;"><strong>Artigo:</strong> ' +
      esc(artTitulo || '(sem título)') +
      '</p>' +
      '<p style="margin:0 0 8px;"><strong>Autor:</strong> ' +
      esc(autorNome || '(autor não identificado)') +
      '</p>' +
      '<p style="margin:0 0 22px;"><strong>Tema:</strong> ' +
      esc(temaExibido || '(tema não informado)') +
      '</p>' +
      '<p style="margin:0 0 22px;">' +
      button(C1_SITE + '/admin/revistas/artigos', 'Revisar no painel') +
      '</p>' +
      '<p style="margin:0;color:#64748b;font-size:14px;">Você pode revisar, aprovar ou devolver o artigo em <strong>/admin/revistas/artigos</strong>.</p>'

    try {
      send(
        'mateus@educacaosst.com.br',
        'Mateus de Carvalho',
        'Novo artigo enviado: ' + (artTitulo || '(sem título)'),
        mailMateus,
        'Novo artigo recebido',
      )
    } catch (errMail1) {
      console.error(
        '[artigo-submissao] falha ao enviar e-mail editorial: ' +
          (errMail1 && errMail1.message ? errMail1.message : errMail1),
      )
    }
    try {
      logMail(
        'mateus@educacaosst.com.br',
        'Mateus de Carvalho',
        'artigo_submetido_admin',
        'Novo artigo enviado: ' + (artTitulo || '(sem título)'),
      )
    } catch (errLog1) {
      console.error(
        '[artigo-submissao] falha ao gravar email_logs (admin): ' +
          (errLog1 && errLog1.message ? errLog1.message : errLog1),
      )
    }

    // --- e-mail de confirmação ao autor -----------------------------------
    if (autorEmail) {
      var mailAutor =
        '<p style="margin:0 0 14px;">Olá, ' +
        esc(autorNome || 'autor') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Recebemos seu artigo <strong>' +
        esc(artTitulo || '') +
        '</strong> com sucesso.</p>' +
        (temaExibido
          ? '<p style="margin:0 0 14px;"><strong>Tema:</strong> ' + esc(temaExibido) + '</p>'
          : '') +
        '<p style="margin:0 0 14px;">Nossa equipe editorial vai analisar o conteúdo e entrará em contato pelo seu e-mail.</p>' +
        '<p style="margin:0 0 22px;">' +
        button(C1_SITE, 'Acessar a plataforma') +
        '</p>' +
        '<p style="margin:0;color:#64748b;font-size:14px;">Obrigado por compartilhar seu conhecimento em SST!</p>'

      try {
        send(autorEmail, autorNome, 'Recebemos seu artigo', mailAutor, 'Recebemos seu artigo')
      } catch (errMail2) {
        console.error(
          '[artigo-submissao] falha ao enviar confirmação ao autor ' +
            autorEmail +
            ': ' +
            (errMail2 && errMail2.message ? errMail2.message : errMail2),
        )
      }
      try {
        logMail(autorEmail, autorNome, 'artigo_submetido_autor', 'Recebemos seu artigo')
      } catch (errLog2) {
        console.error(
          '[artigo-submissao] falha ao gravar email_logs (autor): ' +
            (errLog2 && errLog2.message ? errLog2.message : errLog2),
        )
      }
    }
  } catch (errGeral) {
    console.error(
      '[artigo-submissao] erro inesperado (create): ' +
        (errGeral && errGeral.message ? errGeral.message : errGeral),
    )
  }
  return e.next()
}, 'articles')

// --- (2) articles: e-mails por mudança de status ---------------------------
onRecordAfterUpdateSuccess((e) => {
  try {
    // valor antigo vs novo — só dispara quando o status MUDA
    var antes = ''
    try {
      antes = String(e.recordOriginalCopy().getString('status') || '').trim()
    } catch (_) {}
    var agora = String(e.record.getString('status') || '').trim()
    if (!agora || agora === antes) return e.next()
    if (agora !== 'approved' && agora !== 'rejected') return e.next()

    var C2_FONT = 'Arial,Helvetica,sans-serif'
    var C2_SITE = 'https://www.educacaosst.com.br'
    var C2_LOGO = 'https://www.educacaosst.com.br/icon-192.png'

    // --- helpers inline (idênticos aos do callback de create) --------------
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
      var safeHref = esc2(href || C2_SITE)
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
        C2_FONT +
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
        C2_LOGO +
        '" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;outline:none;text-decoration:none;" />' +
        '<p style="margin:0;font-family:' +
        C2_FONT +
        ';font-size:16px;font-weight:bold;color:#0f172a;letter-spacing:.4px;">Educação SST</p>' +
        '</td></tr>' +
        '<tr><td style="padding:16px 40px 36px;font-family:' +
        C2_FONT +
        ';font-size:16px;line-height:1.6;color:#334155;">' +
        '<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a;">' +
        titulo +
        '</h1>' +
        '$BODY$' +
        '</td></tr>' +
        '<tr><td style="padding:18px 40px;border-top:1px solid #e2e8f0;font-family:' +
        C2_FONT +
        ';font-size:13px;line-height:1.5;color:#64748b;">' +
        'Você recebeu este e-mail porque enviou um artigo à Plataforma Educação SST.<br />' +
        '<a href="' +
        C2_SITE +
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

    var artTitulo = String(e.record.getString('title') || '').trim()
    var artId = String(e.record.id || '')
    var comentarios = String(e.record.getString('editorial_comments') || '').trim()

    var autorNome = ''
    var autorEmail = ''
    try {
      var autor = $app.findRecordById('authors', e.record.getString('author'))
      autorNome = String(autor.getString('name') || '').trim()
      autorEmail = String(autor.getString('email') || '').trim()
    } catch (errAutor) {
      console.error(
        '[artigo-submissao] autor não encontrado para artigo ' +
          artId +
          ': ' +
          (errAutor && errAutor.message ? errAutor.message : errAutor),
      )
    }

    if (autorEmail) {
      var assunto = ''
      var body = ''
      var logTipo = ''

      if (agora === 'approved') {
        assunto = 'Seu artigo foi aprovado'
        logTipo = 'artigo_aprovado'
        body =
          '<p style="margin:0 0 14px;">Olá, ' +
          esc2(autorNome || 'autor') +
          '!</p>' +
          '<p style="margin:0 0 14px;">Boa notícia: seu artigo <strong>' +
          esc2(artTitulo || '') +
          '</strong> foi aprovado pela nossa equipe editorial.</p>' +
          '<p style="margin:0 0 22px;">' +
          button2(C2_SITE, 'Acessar a plataforma') +
          '</p>' +
          '<p style="margin:0;color:#64748b;font-size:14px;">Ele já entra na fila das próximas edições da Revista Educação SST.</p>'
      } else {
        assunto = 'Seu artigo não foi selecionado desta vez'
        logTipo = 'artigo_rejeitado'
        body =
          '<p style="margin:0 0 14px;">Olá, ' +
          esc2(autorNome || 'autor') +
          '!</p>' +
          '<p style="margin:0 0 14px;">Agradecemos por enviar o artigo <strong>' +
          esc2(artTitulo || '') +
          '</strong>, mas ele não foi selecionado desta vez.</p>' +
          (comentarios
            ? '<p style="margin:0 0 8px;"><strong>Comentários da equipe editorial:</strong></p>' +
              '<div style="background-color:#f8fafc;border-left:4px solid #facc15;border-radius:6px;padding:14px 18px;margin:0 0 22px;">' +
              esc2(comentarios).replace(/\n/g, '<br />') +
              '</div>'
            : '') +
          '<p style="margin:0 0 22px;">' +
          button2(C2_SITE, 'Enviar outro artigo') +
          '</p>' +
          '<p style="margin:0;color:#64748b;font-size:14px;">Ficaremos felizes em receber novas propostas suas em uma próxima chamada.</p>'
      }

      try {
        send2(autorEmail, autorNome, assunto, body, assunto)
      } catch (errMail) {
        console.error(
          '[artigo-submissao] falha ao enviar (' +
            logTipo +
            ') artigo=' +
            artId +
            ': ' +
            (errMail && errMail.message ? errMail.message : errMail),
        )
      }
      try {
        logMail2(autorEmail, autorNome, logTipo, assunto)
      } catch (errLog) {
        console.error(
          '[artigo-submissao] falha ao gravar email_logs (' +
            logTipo +
            '): ' +
            (errLog && errLog.message ? errLog.message : errLog),
        )
      }
    }
  } catch (errGeral2) {
    console.error(
      '[artigo-submissao] erro inesperado (status): ' +
        (errGeral2 && errGeral2.message ? errGeral2.message : errGeral2),
    )
  }
  return e.next()
}, 'articles')
