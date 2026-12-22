// ---------------------------------------------------------------------------
// MENTORIAS — INTERESSE (rota pública + lista admin).
//
// POST /backend/v1/mentorias/{id}/interesse (pública, com ou sem login):
//   - Logado: name/email preenchidos da conta (name pode vir do body se
//     usuário não tem nome; e-mail SEMPRE da conta quando logado).
//   - Deslogado: exige name + email válido (whatsapp opcional).
//   - DEDUPE: um interesse por e-mail por mentoria — repetido responde
//     {ok:true} sem duplicar (padrão do aceite de termo em 0223).
//   - ANTI-SPAM: máx 5 pedidos por IP por hora (janela deslizante, contados
//     com findRecordsByFilter + loop manual — SEM newQuery COUNT/SUM).
//   - E-mail para mateus@educacaosst.com.br via Brevo com o MESMO visual
//     dos transacionais (cópia inline do shell de mentorship_email_lib.js —
//     funções top-level de outros arquivos não são visíveis em callbacks).
//     Falha de e-mail NÃO bloqueia a resposta.
//   - Log em email_logs com email_type = "mentorship_interest".
//
// GET /backend/v1/admin/mentorias/interessados?mentorship= (somente admin):
//   lista nome, e-mail, whatsapp, data (created) e avisado em (notified_at).
//
// CONVENÇÃO JSVM: toda a lógica fica INLINE dentro do callback — nada de
// helpers top-level de outros arquivos; sem imports; logs via console.log.
// CONVENÇÃO JSVM (rígida): NENHUMA constante/função top-level — tudo inline
// dentro de cada callback (top-level causa "Hook scoping error" neste runtime).
// ---------------------------------------------------------------------------

// --- POST /backend/v1/mentorias/{id}/interesse ------------------------------
routerAdd('POST', '/backend/v1/mentorias/{id}/interesse', function (e) {
  var MINT_EMAIL_FONT = 'Arial,Helvetica,sans-serif'
  var MINT_EMAIL_LOGO_URL = 'https://www.educacaosst.com.br/icon-192.png'
  var MINT_EMAIL_SITE_URL = 'https://www.educacaosst.com.br'
  var MINT_EMAIL_SENDER = 'mentoria@educacaosst.com.br'
  var MINT_DEST = 'mateus@educacaosst.com.br'
  var MINT_LIMITE_POR_HORA = 5

  var info = e.requestInfo()
  var body = (info && info.body) || {}
  var mentorshipId = ''
  try {
    mentorshipId = String(e.request.pathValue('id') || '').trim()
  } catch (_) {
    mentorshipId = ''
  }
  if (!mentorshipId) return e.json(400, { ok: false, message: 'Mentoria não informada.' })

  // ---------- Mentoria existe? ----------
  var mentoria = null
  try {
    mentoria = $app.findRecordById('mentorships', mentorshipId)
  } catch (_) {
    mentoria = null
  }
  if (!mentoria) return e.json(404, { ok: false, message: 'Mentoria não encontrada.' })

  // ---------- Login? dados da conta; senão exige name+email do body ----------
  var authId = ''
  try {
    authId = String(info.auth.get('id') || '').trim()
  } catch (_) {
    authId = ''
  }

  var nome = String(body.name || '').trim()
  var email = String(body.email || '')
    .trim()
    .toLowerCase()
  var whatsapp = String(body.whatsapp || '').trim()

  if (authId) {
    // Logado: e-mail SEMPRE da conta; nome da conta (fallback: body).
    try {
      email = String(info.auth.email() || '')
        .trim()
        .toLowerCase()
    } catch (_) {
      try {
        email = String(info.auth.get('email') || '')
          .trim()
          .toLowerCase()
      } catch (_2) {
        email = ''
      }
    }
    if (!nome) {
      try {
        nome = String(info.auth.get('name') || '').trim()
      } catch (_3) {}
    }
    if (!email) return e.json(400, { ok: false, message: 'Conta sem e-mail válido.' })
  } else {
    if (!nome) return e.json(400, { ok: false, message: 'Informe seu nome.' })
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return e.json(400, { ok: false, message: 'Informe um e-mail válido.' })
    }
  }
  if (nome.length > 200) nome = nome.slice(0, 200)
  if (whatsapp.length > 30) whatsapp = whatsapp.slice(0, 30)

  // ---------- Anti-spam: máx N pedidos por IP na última hora ----------
  var clientIp = ''
  var xff = ''
  try {
    xff = String(e.request.header.get('X-Forwarded-For') || '')
  } catch (_) {
    xff = ''
  }
  if (xff) clientIp = xff.split(',')[0].trim()
  if (!clientIp) {
    try {
      clientIp = String(e.request.header.get('X-Real-IP') || '').trim()
    } catch (_) {
      clientIp = ''
    }
  }
  if (!clientIp) {
    try {
      clientIp = String(e.request.remoteAddr || '').trim()
    } catch (_) {
      clientIp = ''
    }
  }
  clientIp = clientIp.replace(/^::ffff:/, '').trim()
  if (clientIp) {
    var umaHoraAtras = new Date(Date.now() - 3600 * 1000).toISOString()
    var recentes = []
    try {
      recentes = $app.findRecordsByFilter(
        'mentorship_interests',
        "created >= '" + umaHoraAtras + "' && ip = '" + clientIp.replace(/'/g, '') + "'",
        '-created',
        50,
        0,
      )
    } catch (_) {
      recentes = []
    }
    if (recentes && recentes.length >= MINT_LIMITE_POR_HORA) {
      return e.json(429, {
        ok: false,
        message: 'Muitas solicitações. Tente novamente mais tarde.',
      })
    }
  }

  // ---------- DEDUPE: um interesse por e-mail por mentoria ----------
  var existentes = []
  try {
    existentes = $app.findRecordsByFilter(
      'mentorship_interests',
      "mentorship = '" + mentorshipId + "' && email = '" + email.replace(/'/g, '') + "'",
      '-created',
      1,
      0,
    )
  } catch (_) {
    existentes = []
  }
  if (existentes && existentes.length > 0) {
    return e.json(200, { ok: true, jaRegistrado: true })
  }

  // ---------- Grava o interesse ----------
  var col = null
  try {
    col = $app.findCollectionByNameOrId('mentorship_interests')
  } catch (errC) {
    return e.json(500, { ok: false, message: 'Coleção de interesses indisponível.' })
  }
  var rec = new Record(col)
  rec.set('mentorship', mentorshipId)
  if (authId) rec.set('user', authId)
  rec.set('name', nome)
  rec.set('email', email)
  if (whatsapp) rec.set('whatsapp', whatsapp)
  if (clientIp) rec.set('ip', clientIp)
  try {
    $app.save(rec)
  } catch (errS) {
    console.error(
      '[mentorias-interesse] falha ao gravar: ' + (errS && errS.message ? errS.message : errS),
    )
    return e.json(500, { ok: false, message: 'Não foi possível registrar o interesse.' })
  }

  // ---------- E-mail para Mateus (falha não bloqueia) ----------
  try {
    var titulo = String(mentoria.getString('title') || '')
    var mentorNome = ''
    try {
      var mentorId = String(mentoria.getString('mentor') || '').trim()
      if (mentorId) {
        var m = $app.findRecordById('mentors', mentorId)
        mentorNome = String(m.getString('name') || '')
      }
    } catch (_) {}
    var assunto =
      'Novo interesse na mentoria ' +
      titulo +
      ' — ' +
      nome +
      ', ' +
      email +
      (whatsapp ? ', ' + whatsapp : '')
    var corpoHtml = [
      '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head>',
      '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />',
      '<title>Educação SST</title></head>',
      '<body style="margin:0;padding:0;background-color:#f1f5f9;">',
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">',
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">',
      '<tr><td style="height:6px;background-color:#2E9E6D;font-size:0;line-height:0;">&nbsp;</td></tr>',
      '<tr><td align="center" style="padding:28px 40px 8px;font-family:' + MINT_EMAIL_FONT + ';">',
      '<img src="' +
        MINT_EMAIL_LOGO_URL +
        '" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;" />',
      '<p style="margin:0;font-size:16px;font-weight:bold;color:#0f172a;">Educação SST</p></td></tr>',
      '<tr><td align="center" style="padding:16px 40px 0;"><span style="display:inline-block;padding:8px 24px;background-color:#D1FAE5;border-radius:50px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:13px;font-weight:bold;color:#065F46;letter-spacing:1px;">MENTORIAS</span></td></tr>',
      '<tr><td align="center" style="padding:24px 40px 0;font-family:' +
        MINT_EMAIL_FONT +
        ';"><h2 style="margin:0;font-size:26px;color:#1e293b;">Novo interesse em mentoria</h2></td></tr>',
      '<tr><td style="padding:20px 40px 0;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:16px;line-height:26px;color:#334155;">',
      '<p style="margin:0 0 16px;">Olá <strong>Mateus</strong>,</p>',
      '<p style="margin:0 0 16px;">Alguém demonstrou interesse na mentoria abaixo. Entre em contato ou acompanhe os interessados no painel admin:</p>',
      '</td></tr>',
      '<tr><td style="padding:24px 40px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;">',
      '<tr><td style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Mentoria</td><td align="right" style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:1px solid #e2e8f0;">' +
        (titulo
          ? String(titulo).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          : '—') +
        '</td></tr>',
      '<tr><td style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Mentor(a)</td><td align="right" style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:1px solid #e2e8f0;">' +
        (mentorNome
          ? String(mentorNome).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          : '—') +
        '</td></tr>',
      '<tr><td style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">Nome</td><td align="right" style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:1px solid #e2e8f0;">' +
        String(nome).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') +
        '</td></tr>',
      '<tr><td style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;color:#334155;border-bottom:1px solid #e2e8f0;">E-mail</td><td align="right" style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:1px solid #e2e8f0;">' +
        String(email).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') +
        '</td></tr>',
      '<tr><td style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;color:#334155;">WhatsApp</td><td align="right" style="padding:10px 16px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:14px;font-weight:bold;color:#0f172a;">' +
        (whatsapp
          ? String(whatsapp).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          : '—') +
        '</td></tr>',
      '</table></td></tr>',
      '<tr><td align="center" style="padding:32px 40px 8px;"><a href="' +
        MINT_EMAIL_SITE_URL +
        '/admin/mentorias" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:17px;font-weight:bold;color:#0f172a;background-color:#facc15;text-decoration:none;border-radius:10px;">Ver interessados</a></td></tr>',
      '<tr><td style="padding:16px 40px 32px;font-family:' +
        MINT_EMAIL_FONT +
        ';font-size:12px;color:#94a3b8;border-top:1px solid #e2e8f0;margin-top:16px;"><p style="margin:16px 0 0;">Educação SST LTDA — CNPJ 56.009.540/0001-90 — Dúvidas: assinante@educacaosst.com.br</p></td></tr>',
      '</table></td></tr></table></body></html>',
    ].join('')

    var brevoKey = String($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()
    var enviado = false
    var erroEnvio = ''
    if (!brevoKey) {
      erroEnvio = 'BREVO_API_KEY ausente'
    } else {
      try {
        var res = $http.send({
          url: 'https://api.brevo.com/v3/smtp/email',
          method: 'POST',
          headers: {
            'api-key': brevoKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender: { name: 'Educação SST', email: MINT_EMAIL_SENDER },
            to: [{ email: MINT_DEST, name: 'Mateus' }],
            subject: assunto,
            htmlContent: corpoHtml,
          }),
          timeout: 20,
        })
        enviado = res.statusCode >= 200 && res.statusCode < 300
        if (!enviado) erroEnvio = 'Brevo HTTP ' + res.statusCode
      } catch (errB) {
        erroEnvio = errB && errB.message ? errB.message : 'erro no envio'
      }
    }

    // ---------- Log em email_logs (não bloqueia a resposta) ----------
    try {
      var logsCol = $app.findCollectionByNameOrId('email_logs')
      var log = new Record(logsCol)
      log.set('recipient_email', MINT_DEST)
      log.set('recipient_name', 'Mateus')
      log.set('email_type', 'mentorship_interest')
      log.set('sent', !!enviado)
      if (enviado) log.set('sent_at', new Date().toISOString())
      log.set('error_message', enviado ? '' : String(erroEnvio || 'erro desconhecido'))
      if (authId) log.set('user', authId)
      $app.save(log)
    } catch (errL) {
      console.error(
        '[mentorias-interesse] falha ao gravar email_logs: ' +
          (errL && errL.message ? errL.message : errL),
      )
    }
  } catch (errMail) {
    console.error(
      '[mentorias-interesse] falha no e-mail (não bloqueia): ' +
        (errMail && errMail.message ? errMail.message : errMail),
    )
  }

  return e.json(200, { ok: true })
})

// --- GET /backend/v1/admin/mentorias/interessados?mentorship= ---------------
routerAdd('GET', '/backend/v1/admin/mentorias/interessados', function (e) {
  var info = e.requestInfo()
  if (!info || !info.auth || info.auth.get('role') !== 'admin') {
    return e.json(403, { ok: false, message: 'Acesso restrito ao admin.' })
  }

  try {
    var q = (info && info.query) || {}
    var mentorshipId = String(q.mentorship + '').trim()
    if (!mentorshipId) {
      return e.json(400, { ok: false, message: 'Parâmentor mentorship é obrigatório.' })
    }

    var recs = []
    try {
      recs = $app.findRecordsByFilter(
        'mentorship_interests',
        "mentorship = '" + mentorshipId + "'",
        '-created',
        500,
        0,
      )
    } catch (_) {
      recs = []
    }

    var itens = []
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i]
      var created = ''
      try {
        created = String(r.get('created') || '')
      } catch (_c) {}
      var notified = ''
      try {
        var nd = r.get('notified_at')
        if (nd) notified = String(nd)
      } catch (_n) {}
      itens.push({
        id: String(r.id || ''),
        name: String(r.getString('name') || ''),
        email: String(r.getString('email') || ''),
        whatsapp: String(r.getString('whatsapp') || ''),
        created: created,
        notified_at: notified,
      })
    }

    return e.json(200, { ok: true, total: itens.length, itens: itens })
  } catch (err) {
    console.error(
      '[admin/mentorias/interessados] erro: ' + (err && err.message ? err.message : err),
    )
    return e.json(500, { ok: false, message: 'Erro ao listar os interessados.' })
  }
})
