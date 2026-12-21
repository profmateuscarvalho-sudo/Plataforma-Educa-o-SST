// ============================================================================
// "Enviar para a Revista" (causos + artigos) — E-MAILS AO AUTOR.
// ----------------------------------------------------------------------------
//   (a) ao CRIAR um magazine_submissions → "Recebemos seu ..." (tipo submission_received)
//   (b) quando status MUDA para:
//         - selecionado     → "foi selecionado para a edição de [magazine]"
//         - publicado       → "está na edição de [magazine]!" + botão + convite a compartilhar
//         - nao_selecionado → agradecimento curto convidando a enviar outro
//       em_analise / aprovado_reserva / recebido NÃO enviam nada.
//   Tipo no email_logs: submission_status (letra o status no assunto).
//   Idempotência: só dispara quando status(novo) ≠ status(original); salvar o
//   mesmo valor de novo não reenvia.
//
// Mesmo caminho Brevo dos demais e-mails ($http.send + $secrets.get('BREVO_API_KEY'),
// remetente assinante@) e mesmo shell visual. Falha de envio nunca reverte a
// gravação (try/catch + console.error).
//
// REGRAS JSVM: sem imports; helpers declarados DENTRO de cada callback
// (top-level não é visível nos callbacks); usar e.record.original().
// ============================================================================

// --- (a) criação: e-mail "recebemos" ---------------------------------------
onRecordAfterCreateSuccess((e) => {
  try {
    var F = 'Arial,Helvetica,sans-serif'
    var SITE = 'https://www.educacaosst.com.br'
    var LOGO = 'https://www.educacaosst.com.br/icon-192.png'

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
      var h = esc(href || SITE)
      var l = esc(label || 'Acessar')
      var vml =
        '<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' +
        h +
        '" style="height:52px;v-text-anchor:middle;width:280px;" arcsize="19%" stroke="f" fillcolor="' +
        bg +
        '"><w:anchorlock /><center style="color:' +
        tc +
        ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">' +
        l +
        '</center></v:roundrect><![endif]-->'
      var html =
        '<!--[if !mso]><!--><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="' +
        bg +
        '" style="background-color:' +
        bg +
        ';border-radius:10px;"><a href="' +
        h +
        '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
        F +
        ';font-size:17px;font-weight:bold;color:' +
        tc +
        ';text-decoration:none;border-radius:10px;">' +
        l +
        '</a></td></tr></table><!--<![endif]-->'
      return vml + html
    }
    function shell(titulo, corpo) {
      return (
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
        '<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>Educação SST</title></head>' +
        '<body style="margin:0;padding:0;background-color:#f1f5f9;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
        '<tr><td style="height:6px;background-color:#2E9E6D;font-size:0;line-height:0;">&nbsp;</td></tr>' +
        '<tr><td align="center" style="padding:32px 40px 8px;"><img src="' +
        LOGO +
        '" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;" />' +
        '<p style="margin:0;font-family:' +
        F +
        ';font-size:16px;font-weight:bold;color:#0f172a;">Educação SST</p></td></tr>' +
        '<tr><td style="padding:16px 40px 36px;font-family:' +
        F +
        ';font-size:16px;line-height:1.6;color:#334155;"><h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a;">' +
        titulo +
        '</h1>' +
        corpo +
        '</td></tr>' +
        '<tr><td style="padding:18px 40px;border-top:1px solid #e2e8f0;font-family:' +
        F +
        ';font-size:13px;line-height:1.5;color:#64748b;">Você recebeu este e-mail porque participa da Revista Educação SST.<br /><a href="' +
        SITE +
        '" style="color:#2E9E6D;text-decoration:none;">www.educacaosst.com.br</a></td></tr></table></td></tr></table></body></html>'
      )
    }
    function send(dest, nome, assunto, titulo, corpo) {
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
          to: [{ email: dest, name: nome || dest }],
          subject: assunto,
          htmlContent: shell(titulo, corpo),
        }),
        timeout: 30,
      })
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error('Brevo HTTP ' + res.statusCode + ': ' + String(res.raw || '').slice(0, 300))
      }
    }
    function logMail(dest, nome, tipo, assunto) {
      var col = $app.findCollectionByNameOrId('email_logs')
      var lg = new Record(col)
      lg.set('recipient_email', dest)
      lg.set('recipient_name', nome || dest)
      lg.set('email_type', tipo)
      lg.set('sent', true)
      lg.set('sent_at', new Date().toISOString())
      $app.saveNoValidate(lg)
    }

    var tipo = String(e.record.getString('type') || '') === 'causo' ? 'causo' : 'artigo'
    var rotulo = tipo === 'causo' ? 'causo' : 'artigo'
    var titulo = String(e.record.getString('title') || '').trim() || '(sem título)'
    var user = $app.findRecordById('users', e.record.getString('user'))
    var dest = String(user.getString('email') || '').trim()
    var nome = String(user.getString('name') || '').trim()
    if (!dest) return e.next()

    var assunto = 'Recebemos seu ' + rotulo + ' "' + titulo + '"'
    var corpo =
      '<p style="margin:0 0 14px;">Olá, ' +
      esc(nome || 'autor') +
      '!</p>' +
      '<p style="margin:0 0 14px;">Recebemos seu ' +
      rotulo +
      ' <strong>' +
      esc(titulo) +
      '</strong>. Nossa equipe editorial vai analisar e você acompanha tudo em <strong>Meus envios</strong>.</p>' +
      '<p style="margin:0 0 22px;">' +
      button(SITE + '/plataforma/enviar-revista', 'Acompanhar meus envios') +
      '</p>' +
      '<p style="margin:0;color:#64748b;font-size:14px;">Obrigado por compartilhar seu conhecimento em SST!</p>'
    try {
      send(dest, nome, assunto, 'Recebemos seu ' + rotulo, corpo)
    } catch (errM) {
      console.error(
        '[submissao-revista] falha ao enviar recebimento: ' +
          (errM && errM.message ? errM.message : errM),
      )
    }
    try {
      logMail(dest, nome, 'submission_received', assunto)
    } catch (errL) {
      console.error(
        '[submissao-revista] falha ao gravar email_logs (recebido): ' +
          (errL && errL.message ? errL.message : errL),
      )
    }
  } catch (errGeral) {
    console.error(
      '[submissao-revista] erro inesperado (create): ' +
        (errGeral && errGeral.message ? errGeral.message : errGeral),
    )
  }
  return e.next()
}, 'magazine_submissions')

// --- (b) mudança de status: selecionado / publicado / nao_selecionado ------
onRecordAfterUpdateSuccess((e) => {
  try {
    var antes = ''
    try {
      antes = String(e.record.original().getString('status') || '').trim()
    } catch (_) {}
    var agora = String(e.record.getString('status') || '').trim()
    if (!agora || agora === antes) return e.next()
    if (agora !== 'selecionado' && agora !== 'publicado' && agora !== 'nao_selecionado')
      return e.next()

    var F2 = 'Arial,Helvetica,sans-serif'
    var SITE2 = 'https://www.educacaosst.com.br'
    var LOGO2 = 'https://www.educacaosst.com.br/icon-192.png'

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
      var h = esc2(href || SITE2)
      var l = esc2(label || 'Acessar')
      var vml =
        '<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' +
        h +
        '" style="height:52px;v-text-anchor:middle;width:280px;" arcsize="19%" stroke="f" fillcolor="' +
        bg +
        '"><w:anchorlock /><center style="color:' +
        tc +
        ';font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">' +
        l +
        '</center></v:roundrect><![endif]-->'
      var html =
        '<!--[if !mso]><!--><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="' +
        bg +
        '" style="background-color:' +
        bg +
        ';border-radius:10px;"><a href="' +
        h +
        '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
        F2 +
        ';font-size:17px;font-weight:bold;color:' +
        tc +
        ';text-decoration:none;border-radius:10px;">' +
        l +
        '</a></td></tr></table><!--<![endif]-->'
      return vml + html
    }
    function shell2(titulo, corpo) {
      return (
        '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">' +
        '<html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>Educação SST</title></head>' +
        '<body style="margin:0;padding:0;background-color:#f1f5f9;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
        '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
        '<tr><td style="height:6px;background-color:#2E9E6D;font-size:0;line-height:0;">&nbsp;</td></tr>' +
        '<tr><td align="center" style="padding:32px 40px 8px;"><img src="' +
        LOGO2 +
        '" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;" />' +
        '<p style="margin:0;font-family:' +
        F2 +
        ';font-size:16px;font-weight:bold;color:#0f172a;">Educação SST</p></td></tr>' +
        '<tr><td style="padding:16px 40px 36px;font-family:' +
        F2 +
        ';font-size:16px;line-height:1.6;color:#334155;"><h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a;">' +
        titulo +
        '</h1>' +
        corpo +
        '</td></tr>' +
        '<tr><td style="padding:18px 40px;border-top:1px solid #e2e8f0;font-family:' +
        F2 +
        ';font-size:13px;line-height:1.5;color:#64748b;">Você recebeu este e-mail porque participa da Revista Educação SST.<br /><a href="' +
        SITE2 +
        '" style="color:#2E9E6D;text-decoration:none;">www.educacaosst.com.br</a></td></tr></table></td></tr></table></body></html>'
      )
    }
    function send2(dest, nome, assunto, titulo, corpo) {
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
          to: [{ email: dest, name: nome || dest }],
          subject: assunto,
          htmlContent: shell2(titulo, corpo),
        }),
        timeout: 30,
      })
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error('Brevo HTTP ' + res.statusCode + ': ' + String(res.raw || '').slice(0, 300))
      }
    }
    function logMail2(dest, nome, tipo, assunto) {
      var col = $app.findCollectionByNameOrId('email_logs')
      var lg = new Record(col)
      lg.set('recipient_email', dest)
      lg.set('recipient_name', nome || dest)
      lg.set('email_type', tipo)
      lg.set('sent', true)
      lg.set('sent_at', new Date().toISOString())
      $app.saveNoValidate(lg)
    }

    var tipo2 = String(e.record.getString('type') || '') === 'causo' ? 'causo' : 'artigo'
    var rot = tipo2 === 'causo' ? 'causo' : 'artigo'
    var tit = String(e.record.getString('title') || '').trim() || '(sem título)'
    var user2 = $app.findRecordById('users', e.record.getString('user'))
    var dest2 = String(user2.getString('email') || '').trim()
    var nome2 = String(user2.getString('name') || '').trim()
    if (!dest2) return e.next()

    // edição (magazine) — nome e id para o link
    var edNome = ''
    var edId = ''
    try {
      var mid = e.record.getString('magazine')
      if (mid) {
        var mag = $app.findRecordById('magazines', mid)
        edNome = String(mag.getString('title') || '').trim()
        edId = mag.id
      }
    } catch (errMag) {
      console.error(
        '[submissao-revista] edição não encontrada: ' +
          (errMag && errMag.message ? errMag.message : errMag),
      )
    }
    var edTxt = edNome ? 'a edição de ' + edNome : 'a próxima edição'

    var assunto2 = ''
    var titShell = ''
    var corpo2 = ''

    if (agora === 'selecionado') {
      assunto2 = 'Seu ' + rot + ' foi selecionado para ' + edTxt + ' da Revista Educação SST!'
      titShell = 'Você foi selecionado!'
      corpo2 =
        '<p style="margin:0 0 14px;">Olá, ' +
        esc2(nome2 || 'autor') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Seu ' +
        rot +
        ' <strong>' +
        esc2(tit) +
        '</strong> foi selecionado para ' +
        esc2(edTxt) +
        ' da Revista Educação SST!</p>' +
        '<p style="margin:0 0 14px;">Em breve entraremos em contato com os próximos passos.</p>'
    } else if (agora === 'publicado') {
      assunto2 = 'Seu ' + rot + ' está na ' + (edNome ? 'edição de ' + edNome : 'nova edição') + '!'
      titShell = 'Seu ' + rot + ' está publicado!'
      var linkEd = edId ? SITE2 + '/plataforma/revista/' + edId : SITE2 + '/revistas'
      corpo2 =
        '<p style="margin:0 0 14px;">Olá, ' +
        esc2(nome2 || 'autor') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Seu ' +
        rot +
        ' <strong>' +
        esc2(tit) +
        '</strong> está na ' +
        (edNome ? 'edição de <strong>' + esc2(edNome) + '</strong>' : 'nova edição') +
        ' da Revista Educação SST!</p>' +
        '<p style="margin:0 0 22px;">' +
        button2(linkEd, 'Ver a edição') +
        '</p>' +
        '<p style="margin:0 0 14px;">Compartilhe com seus colegas e ajude a levar a cultura de SST a mais gente.</p>'
    } else {
      // nao_selecionado
      assunto2 = 'Obrigado por enviar seu ' + rot + ', ' + nome2.split(' ')[0]
      titShell = 'Obrigado por enviar seu ' + rot
      corpo2 =
        '<p style="margin:0 0 14px;">Olá, ' +
        esc2(nome2 || 'autor') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Agradecemos por enviar seu ' +
        rot +
        ' <strong>' +
        esc2(tit) +
        '</strong>. Desta vez ele não será publicado, mas valorizamos muito sua contribuição.</p>' +
        '<p style="margin:0 0 14px;">Convidamos você a enviar outro ' +
        rot +
        ' na próxima oportunidade.</p>' +
        '<p style="margin:0 0 22px;">' +
        button2(SITE2 + '/plataforma/enviar-revista', 'Enviar outro') +
        '</p>'
    }

    try {
      send2(dest2, nome2, assunto2, titShell, corpo2)
    } catch (errM2) {
      console.error(
        '[submissao-revista] falha ao enviar (' +
          agora +
          '): ' +
          (errM2 && errM2.message ? errM2.message : errM2),
      )
    }
    try {
      logMail2(dest2, nome2, 'submission_status', assunto2)
    } catch (errL2) {
      console.error(
        '[submissao-revista] falha ao gravar email_logs (' +
          agora +
          '): ' +
          (errL2 && errL2.message ? errL2.message : errL2),
      )
    }
  } catch (errGeral2) {
    console.error(
      '[submissao-revista] erro inesperado (update): ' +
        (errGeral2 && errGeral2.message ? errGeral2.message : errGeral2),
    )
  }
  return e.next()
}, 'magazine_submissions')
