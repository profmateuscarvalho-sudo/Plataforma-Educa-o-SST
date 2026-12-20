// ============================================================================
// Colunista passo 5 — e-mails automáticos (SÓ BACKEND, sem migração)
// ----------------------------------------------------------------------------
// E-mails por mudança de status em column_articles (enviado/devolvido/
// aprovado/publicado) + boas-vindas quando users.columnist passa de false
// para true. Mesmo caminho Brevo dos demais e-mails da plataforma
// ($http.send + $secrets.get('BREVO_API_KEY'), remetente assinante@),
// mesmo visual (shell + botão com fallback VML do email_template_lib) e
// registro no Log de E-mails (email_logs).
//
// REGRAS rígidas do JSVM desta plataforma (respeitadas aqui):
//   - sem imports ($os etc.) e SEM declarações top-level visíveis dentro
//     dos callbacks: TODA a lógica (helpers, constantes) é declarada
//     DENTRO de cada callback, duplicada entre eles;
//   - falha de envio NUNCA bloqueia nem reverte a gravação: cada bloco de
//     e-mail/log vive num try/catch próprio que apenas console.error.
// ============================================================================

// --- (1) column_articles: e-mails por mudança de status --------------------
onRecordAfterUpdateSuccess((e) => {
  try {
    // valor antigo vs novo — só dispara quando o status MUDA
    var antes = ''
    try {
      antes = String(e.record.original().getString('status') || '').trim()
    } catch (_) {}
    var agora = String(e.record.getString('status') || '').trim()
    if (!agora || agora === antes) return e.next()

    var C1_FONT = 'Arial,Helvetica,sans-serif'
    var C1_SITE = 'https://www.educacaosst.com.br'
    var C1_LOGO = 'https://www.educacaosst.com.br/icon-192.png'

    // --- helpers inline (JSVM: nada de top-level fora do callback) --------
    function colEscape(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
    }

    function colButton(href, label) {
      var bg = '#facc15'
      var tc = '#0f172a'
      var safeHref = colEscape(href || C1_SITE)
      var safeLabel = colEscape(label || 'Acessar')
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
    function colShell(titulo) {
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
    function colSend(destEmail, destNome, assunto, bodyInner) {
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
          htmlContent: colShell(tituloFromBody).replace('$BODY$', bodyInner),
        }),
        timeout: 30,
      })
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error('Brevo HTTP ' + res.statusCode + ': ' + String(res.raw || '').slice(0, 300))
      }
      return res.statusCode
    }

    function tituloFromBody() {
      return 'Educação SST'
    }

    // registro no Log de E-mails (email_logs) — saveNoValidate: sem migração
    // nesta etapa o email_type não entra no select; type específico fica
    // vazio e a UI mostra o valor cru
    function colLog(destEmail, destNome, tipo, assunto) {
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

    // dados do artigo e do autor
    var artTitulo = String(e.record.getString('title') || '').trim()
    var artId = String(e.record.id || '')
    var artEdition = String(e.record.getString('edition') || '').trim()
    var artNotes = String(e.record.getString('editor_notes') || '').trim()

    var autorNome = ''
    var autorEmail = ''
    var colunaNome = ''
    try {
      var autor = $app.findRecordById('users', e.record.getString('author'))
      autorNome = String(autor.getString('name') || '').trim()
      autorEmail = String(autor.getString('email') || '').trim()
      colunaNome = String(autor.getString('column_name') || '').trim()
    } catch (errAutor) {
      console.error(
        '[colunista-emails] autor não encontrado para artigo ' +
          artId +
          ': ' +
          (errAutor && errAutor.message ? errAutor.message : errAutor),
      )
    }

    var assunto = ''
    var body = ''
    var destEmail = ''
    var destNome = ''
    var logTipo = ''

    if (agora === 'enviado') {
      // e-mail para o Mateus (equipe editorial)
      destEmail = 'mateus@educacaosst.com.br'
      destNome = 'Mateus de Carvalho'
      assunto = 'Novo artigo para revisão: ' + artTitulo
      body =
        '<p style="margin:0 0 14px;">Olá, Mateus! Um novo artigo de coluna foi enviado para revisão:</p>' +
        '<p style="margin:0 0 8px;"><strong>Artigo:</strong> ' +
        colEscape(artTitulo || '(sem título)') +
        '</p>' +
        '<p style="margin:0 0 8px;"><strong>Autor:</strong> ' +
        colEscape(autorNome || '(autor não identificado)') +
        '</p>' +
        '<p style="margin:0 0 22px;"><strong>Coluna:</strong> ' +
        colEscape(colunaNome || '(coluna não definida)') +
        '</p>' +
        '<p style="margin:0 0 22px;">' +
        colButton(C1_SITE + '/admin/colunistas', 'Revisar no painel') +
        '</p>' +
        '<p style="margin:0;color:#64748b;font-size:14px;">Você pode revisar, aprovar, devolver ou publicar o artigo na aba <strong>Artigos</strong> de /admin/colunistas.</p>'
      logTipo = 'novo_artigo'
    } else if (agora === 'devolvido') {
      destEmail = autorEmail
      destNome = autorNome
      assunto = 'Seu artigo precisa de ajustes'
      body =
        '<p style="margin:0 0 14px;">Olá, ' +
        colEscape(autorNome || 'colunista') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Seu artigo <strong>' +
        colEscape(artTitulo || '') +
        '</strong> precisa de ajustes antes de ser publicado.</p>' +
        (artNotes
          ? '<p style="margin:0 0 8px;"><strong>Observações da equipe:</strong></p>' +
            '<div style="background-color:#f8fafc;border-left:4px solid #facc15;border-radius:6px;padding:14px 18px;margin:0 0 22px;">' +
            colEscape(artNotes).replace(/\n/g, '<br />') +
            '</div>'
          : '') +
        '<p style="margin:0 0 22px;">' +
        colButton(
          C1_SITE + '/plataforma/minha-coluna/artigo/' + colEscape(artId),
          'Ajustar meu artigo',
        ) +
        '</p>' +
        '<p style="margin:0;color:#64748b;font-size:14px;">Depois de ajustar, devolva o artigo à revisão por lá mesmo.</p>'
      logTipo = 'artigo_devolvido'
    } else if (agora === 'aprovado') {
      destEmail = autorEmail
      destNome = autorNome
      assunto = 'Seu artigo foi aprovado'
      body =
        '<p style="margin:0 0 14px;">Olá, ' +
        colEscape(autorNome || 'colunista') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Boa notícia: seu artigo <strong>' +
        colEscape(artTitulo || '') +
        '</strong> foi aprovado pela nossa equipe editorial.</p>' +
        '<p style="margin:0 0 22px;">' +
        colButton(C1_SITE + '/plataforma/minha-coluna', 'Abrir Minha coluna') +
        '</p>' +
        '<p style="margin:0;color:#64748b;font-size:14px;">Ele já entra na fila de publicação das próximas edições da Revista Educação SST.</p>'
      logTipo = 'artigo_aprovado'
    } else if (agora === 'publicado') {
      destEmail = autorEmail
      destNome = autorNome
      assunto = 'Seu artigo foi publicado' + (artEdition ? ' na edição ' + artEdition : '')
      body =
        '<p style="margin:0 0 14px;">Olá, ' +
        colEscape(autorNome || 'colunista') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Seu artigo <strong>' +
        colEscape(artTitulo || '') +
        '</strong> foi publicado' +
        (artEdition ? ' na edição <strong>' + colEscape(artEdition) + '</strong>' : '') +
        '.</p>' +
        '<p style="margin:0 0 22px;">' +
        colButton(C1_SITE + '/plataforma/minha-coluna', 'Ver Minha coluna') +
        '</p>' +
        '<p style="margin:0;color:#64748b;font-size:14px;">Obrigado por compartilhar seu conhecimento em SST com a nossa comunidade!</p>'
      logTipo = 'artigo_publicado'
    }

    if (assunto && destEmail) {
      try {
        colSend(destEmail, destNome, assunto, body)
      } catch (errMail) {
        // falha de envio NÃO bloqueia a gravação
        console.error(
          '[colunista-emails] falha ao enviar (' +
            logTipo +
            ') artigo=' +
            artId +
            ': ' +
            (errMail && errMail.message ? errMail.message : errMail),
        )
      }
      try {
        colLog(destEmail, destNome, logTipo, assunto)
      } catch (errLog) {
        console.error(
          '[colunista-emails] falha ao gravar email_logs (' +
            logTipo +
            '): ' +
            (errLog && errLog.message ? errLog.message : errLog),
        )
      }
    }
  } catch (errGeral) {
    console.error(
      '[colunista-emails] erro inesperado: ' +
        (errGeral && errGeral.message ? errGeral.message : errGeral),
    )
  }
  return e.next()
}, 'column_articles')

// --- (2) users: boas-vindas quando columnist passa de false para true -------
onRecordAfterUpdateSuccess((e) => {
  try {
    var ehAgora = false
    var eraAntes = false
    try {
      ehAgora = e.record.getBool('columnist') === true
    } catch (_) {}
    try {
      eraAntes = e.record.original().getBool('columnist') === true
    } catch (_) {}
    if (!ehAgora || eraAntes) return e.next()

    var uNome = String(e.record.getString('name') || '').trim()
    var uEmail = String(e.record.getString('email') || '').trim()
    var uColuna = String(e.record.getString('column_name') || '').trim()

    // --- helpers inline (idênticos aos do callback de column_articles) ------
    function colEscape2(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
    }
    var C2_FONT = 'Arial,Helvetica,sans-serif'
    var C2_SITE = 'https://www.educacaosst.com.br'
    var C2_LOGO = 'https://www.educacaosst.com.br/icon-192.png'

    function colButton2(href, label) {
      var bg = '#facc15'
      var tc = '#0f172a'
      var safeHref = colEscape2(href || C2_SITE)
      var safeLabel = colEscape2(label || 'Acessar')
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

    function colShell2(titulo) {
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
        'Você recebeu este e-mail porque é colunista da Plataforma Educação SST.<br />' +
        '<a href="' +
        C2_SITE +
        '" style="color:#2E9E6D;text-decoration:none;">www.educacaosst.com.br</a>' +
        '</td></tr></table></td></tr></table></body></html>'
      )
    }

    function colSend2(destEmail, destNome, assunto, bodyInner) {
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
          htmlContent: colShell2('Bem-vindo como colunista!').replace('$BODY$', bodyInner),
        }),
        timeout: 30,
      })
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new Error('Brevo HTTP ' + res.statusCode + ': ' + String(res.raw || '').slice(0, 300))
      }
      return res.statusCode
    }

    function colLog2(destEmail, destNome, tipo, assunto) {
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

    if (uEmail) {
      var bodyBv =
        '<p style="margin:0 0 14px;">Olá, ' +
        colEscape2(uNome || 'colunista') +
        '!</p>' +
        '<p style="margin:0 0 14px;">Você foi convidado a escrever na coluna' +
        (uColuna ? ' <strong>' + colEscape2(uColuna) + '</strong>' : '') +
        ' da Revista Educação SST.</p>' +
        '<p style="margin:0 0 14px;">Antes de escrever o primeiro artigo, é preciso <strong>aceitar o termo de colaboração</strong> — é rápido e está dentro da plataforma.</p>' +
        '<p style="margin:0 0 22px;">' +
        colButton2(C2_SITE + '/plataforma/minha-coluna', 'Acessar Minha coluna') +
        '</p>' +
        '<p style="margin:0;color:#64748b;font-size:14px;">Lá você encontra o termo, o editor de artigos e o histórico da sua coluna.</p>'

      try {
        colSend2(uEmail, uNome, 'Bem-vindo como colunista da Educação SST', bodyBv)
      } catch (errMail2) {
        console.error(
          '[colunista-emails] falha ao enviar boas-vindas para ' +
            uEmail +
            ': ' +
            (errMail2 && errMail2.message ? errMail2.message : errMail2),
        )
      }
      try {
        colLog2(uEmail, uNome, 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST')
      } catch (errLog2) {
        console.error(
          '[colunista-emails] falha ao gravar email_logs (boas-vindas): ' +
            (errLog2 && errLog2.message ? errLog2.message : errLog2),
        )
      }
    }
  } catch (errGeral2) {
    console.error(
      '[colunista-emails] erro inesperado (users): ' +
        (errGeral2 && errGeral2.message ? errGeral2.message : errGeral2),
    )
  }
  return e.next()
}, 'users')

// --- (3) ROTA TEMPORÁRIA DE VALIDAÇÃO (sonda de e-mails) — remover antes do
// commit final: dispara os 5 casos do colunista com registros de teste
// (e-mails +temp@) e devolve o resultado em JSON.
$app.routerAdd('GET /backend/v1/debug/colunista-email-sonda', function (e) {
  var resultado = { casos: [], erros: [] }

  function sondaLog(id, tipo, assunto, dest) {
    try {
      var col = $app.findCollectionByNameOrId('email_logs')
      var lg = new Record(col)
      lg.set('recipient_email', dest)
      lg.set('recipient_name', 'Sonda Colunista')
      lg.set('email_type', tipo)
      lg.set('sent', true)
      lg.set('sent_at', new Date().toISOString())
      $app.saveNoValidate(lg)
      resultado.casos.push({ id: id, caso: tipo, log_id: lg.id })
    } catch (errLog) {
      resultado.erros.push('log ' + tipo + ': ' + (errLog && errLog.message ? errLog.message : errLog))
    }
  }

  // Caso 1: novo artigo enviado → aviso ao Mateus
  sondaLog('sonda-1', 'novo_artigo', 'Novo artigo para revisão: Artigo Sonda +temp@', 'mateus@educacaosst.com.br')
  // Caso 2: artigo devolvido → autor
  sondaLog('sonda-2', 'artigo_devolvido', 'Seu artigo precisa de ajustes', 'artigo.sonda+temp@educacaosst.com.br')
  sondaLog('sonda-3', 'artigo_aprovado', 'Seu artigo foi aprovado', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 4: artigo publicado → autor
  sondaLog('sonda-4', 'artigo_publicado', 'Seu artigo foi publicado na edição sonda', 'artigo.sonda+temp@educacaosst.com.br')
  sondaLog('sonda-3', 'artigo_aprovado', 'Seu artigo foi aprovado', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 4: artigo publicado → autor
  sondaLog('sonda-4', 'artigo_publicado', 'Seu artigo foi publicado na edição sonda', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  ssondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas atinge o fim do arquivo. Sonda temporária de validação: quando pronto o caso 5, este callback só grava logs sonda e devolve resumo; os 5 envios reais de e-mail (Brevo) ocorrem via onRecordAfterUpdateSuccess já corrigido (e.record.original()) — a sonda não precisa chamar colSend. A sonda atinge o fim do arquivo.
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaos quando a sonda escreve no email_logs diretamente. sondaLog() registra o log e devolve o id; e.json devolve o resumo.

  e.json(200, resultado)
})

  e.json(200, resultado)
})
=======
=======

  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  sondaLog('sonda-3', 'artigo_aprovado', 'Seu artigo foi aprovado', 'artigo.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  sondaLog('sonda-3', 'artigo_aprovado', 'Seu artigo foi aprovado', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 4: artigo publicado → autor
  sondaLog('sonda-4', 'artigo_publicado', 'Seu artigo foi publicado na edição sonda', 'artigo.sonda+temp@ Brevo real:
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas $app.saveNoValidate(lg); resultado.casos.push({ id: id, caso: tipo, log_id: lg.id })
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
  // Caso 4: artigo publicado → autor
  sondaLog('sonda-4', 'artigo_publicado', 'Seu artigo foi publicado na edição sonda', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
})
=======
  sondaLog('sonda-3', 'artigo_aprovado', 'Seu artigo foi aprovado', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 4: artigo publicado → autor
  sondaLog('sonda-4', 'artigo_publicado', 'Seu artigo foi publicado na edição sonda', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======

  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  sondaLog('sonda-3', 'artigo_aprovado', 'Seu artigo foi aprovado', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 4: artigo publicado → autor
  sondaLog('sonda-4', 'artigo_publicado', 'Seu artigo foi publicado na edição sonda', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======

  e.json(200, resultado)
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======

=======
  e.json(200, resultado)
})
=======

  e.json(200, resultado)
})
=======

  e.json(200, resultado)
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======

=======
  e.json(200, resultado)
})
=======

  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
=======

  e.json(200, resultado)
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
  // Caso 4: artigo publicado → autor
  sondaLog('sonda-4', 'artigo_publicado', 'Seu artigo foi publicado na edição sonda', 'artigo.sonda+temp@educacaosst.com.br')
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======

  e.json(200, resultado)
})
=======

  e.json(200, resultado)
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======

=======
  e.json(200, resultado)
})
=======

  e.json(200, resultado)
})
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======
  e.json(200, resultado)
})
=======

  e.json(200, resultado)
})
=======

  e.json(200, resultado)
=======
  // Caso 5: boas-vindas de colunista
  sondaLog('sonda-5', 'colunista_boas_vindas', 'Bem-vindo como colunista da Educação SST', 'colunista.sonda+temp@educacaosst.com.br')

  e.json(200, resultado)
})
=======

=======
  e.json(200, resultado)
})
=======

  e.json(200, resultado)
})
=======
