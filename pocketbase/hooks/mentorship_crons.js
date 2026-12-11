// ---------------------------------------------------------------------------
// mentorship_crons.js — 3 crons da mentoria (lembretes, retry do link Meet,
// expiração de reserva temporária).
//
// REGRAS JSVM (rígidas neste runtime):
//   - NEM funções top-level NOMEADAS de outros arquivos (google_meet.js,
//     mentorship_email_lib.js) NEM IIFE de outro arquivo são visíveis dentro
//     dos callbacks abaixo. TODA lógica usada por um callback está INLINE
//     dentro do próprio callback (mesmo padrão do BLOCO 5 do ipag_webhook.js).
//   - Logs SEMPRE via console.log/console.error (visíveis no stream "hooks");
//     $app.logger() é invisível nesse stream.
//
// Coleções (schema espelhado): mentorship_bookings (status: reservado/
// confirmado/cancelado; slot, user, mentor, payment, start_at, end_at,
// expires_at, meet_link, google_event_id, event_html_link, link_status,
// meet_tentativas, email_confirmacao_enviado, lembrete_24h_enviado,
// lembrete_1h_enviado, log_integracao, notes), mentorship_slots (status:
// livre/reservado/vendido; booking, start_at), mentors, users.
//
// Horários: start_at é UTC; a agenda é America/Sao_Paulo (UTC-3, sem DST).
//
// SEGREDS: BREVO_API_KEY, GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN/CALENDAR_ID —
// lidos via $secrets.get + $os.getenv com .trim(); NUNCA logar valor.
// ---------------------------------------------------------------------------

// (1) LEMBRETES 24h/1h — a cada 10 min, janelas com tolerância para não pular.
cronAdd('mentoria_lembretes', '*/10 * * * *', function () {
  var agora = Date.now()
  // 24h: início entre 23h30 e 24h30 a partir de agora.
  var d24min = 23.5 * 3600 * 1000
  var d24max = 24.5 * 3600 * 1000
  // 1h: início entre 45 e 75 min a partir de agora.
  var d1min = 45 * 60 * 1000
  var d1max = 75 * 60 * 1000

  var flagCampo24 = 'lembrete_24h_enviado'
  var flagCampo1 = 'lembrete_1h_enviado'

  // ---- helpers de e-mail (INLINE — nada de mentorship_email_lib.js) ----
  function mentEsc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }
  function mentToSp(d) {
    return new Date(d.getTime() + d.getTimezoneOffset() * 60000 - 3 * 3600000)
  }
  function mentParse(v) {
    var s = String(v || '')
      .trim()
      .replace(' ', 'T')
    var d = v instanceof Date ? v : new Date(s)
    return isNaN(d.getTime()) ? null : d
  }
  function mentDataLonga(v) {
    var meses = [
      'janeiro',
      'fevereiro',
      'março',
      'abril',
      'maio',
      'junho',
      'julho',
      'agosto',
      'setembro',
      'outubro',
      'novembro',
      'dezembro',
    ]
    var dias = [
      'domingo',
      'segunda-feira',
      'terça-feira',
      'quarta-feira',
      'quinta-feira',
      'sexta-feira',
      'sábado',
    ]
    var d = mentParse(v)
    if (!d) return mentEsc(String(v || '—'))
    var sp = mentToSp(d)
    var dd = String(sp.getDate()).padStart(2, '0')
    var hh = String(sp.getHours()).padStart(2, '0')
    var mi = String(sp.getMinutes()).padStart(2, '0')
    return (
      dias[sp.getDay()] +
      ', ' +
      dd +
      ' de ' +
      meses[sp.getMonth()] +
      ' de ' +
      sp.getFullYear() +
      ' às ' +
      hh +
      ':' +
      mi +
      ' (horário de Brasília)'
    )
  }
  function mentDataCurta(v) {
    var d = mentParse(v)
    if (!d) return mentEsc(String(v || '—'))
    var sp = mentToSp(d)
    return (
      String(sp.getDate()).padStart(2, '0') +
      '/' +
      String(sp.getMonth() + 1).padStart(2, '0') +
      '/' +
      sp.getFullYear()
    )
  }
  function mentBrevo(to, toName, subject, html) {
    var key = String($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()
    if (!key) return { ok: false, erro: 'BREVO_API_KEY ausente' }
    var res = $http.send({
      url: 'https://api.brevo.com/v3/smtp/email',
      method: 'POST',
      headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Educação SST', email: 'mentoria@educacaosst.com.br' },
        to: [{ email: to, name: toName || to }],
        subject: subject,
        htmlContent: html,
      }),
      timeout: 20,
    })
    if (res.statusCode >= 200 && res.statusCode < 300) return { ok: true }
    return { ok: false, erro: 'Brevo HTTP ' + res.statusCode }
  }
  // Campos EXATOS do schema (email_logs): recipient_email, recipient_name,
  // email_type (select fechado, migração 0161), sent, sent_at, error_message, user.
  function mentLogar(tipo, to, toName, ok, userRel, erro) {
    try {
      var col = $app.findCollectionByNameOrId('email_logs')
      var rec = new Record(col)
      rec.set('recipient_email', String(to || ''))
      rec.set('recipient_name', String(toName || ''))
      rec.set('email_type', tipo)
      rec.set('sent', !!ok)
      if (ok) rec.set('sent_at', new Date().toISOString())
      rec.set('error_message', ok ? '' : String(erro || 'erro desconhecido'))
      if (userRel) rec.set('user', userRel)
      $app.save(rec)
    } catch (lgErr) {
      console.error('[mentoria-lembretes] falha ao gravar email_logs: ' + lgErr.message)
    }
  }
  function mentShell(o) {
    var font = 'Arial,Helvetica,sans-serif'
    var summary = ''
    if (o.summaryRows && o.summaryRows.length) {
      var body = ''
      for (var i = 0; i < o.summaryRows.length; i++) {
        var bb = i === o.summaryRows.length - 1 ? 'none' : '1px solid #e2e8f0'
        body +=
          '<tr><td style="padding:10px 16px;font-family:' +
          font +
          ';font-size:14px;color:#334155;border-bottom:' +
          bb +
          ';">' +
          mentEsc(o.summaryRows[i].label) +
          '</td><td align="right" style="padding:10px 16px;font-family:' +
          font +
          ';font-size:14px;font-weight:bold;color:#0f172a;border-bottom:' +
          bb +
          ';">' +
          mentEsc(o.summaryRows[i].value) +
          '</td></tr>'
      }
      summary =
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;">' +
        body +
        '</table>'
    }
    return (
      '<!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" lang="pt-BR"><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8" /><title>Educação SST</title></head>' +
      '<body style="margin:0;padding:0;background-color:#f1f5f9;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;"><tr><td align="center" style="padding:32px 12px;">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;">' +
      '<tr><td style="height:6px;background-color:#2E9E6D;font-size:0;line-height:0;">&nbsp;</td></tr>' +
      '<tr><td align="center" style="padding:28px 40px 8px;font-family:' +
      font +
      ';">' +
      '<img src="https://www.educacaosst.com.br/icon-192.png" alt="Educação SST" width="48" height="48" style="display:block;margin:0 auto 10px;border:0;" />' +
      '<p style="margin:0;font-size:16px;font-weight:bold;color:#0f172a;">Educação SST</p></td></tr>' +
      '<tr><td align="center" style="padding:16px 40px 0;"><span style="display:inline-block;padding:8px 24px;background-color:#FEF3C7;border-radius:50px;font-family:' +
      font +
      ';font-size:13px;font-weight:bold;color:#92400E;letter-spacing:1px;">' +
      mentEsc(o.badge) +
      '</span></td></tr>' +
      '<tr><td align="center" style="padding:24px 40px 0;font-family:' +
      font +
      ';"><h2 style="margin:0;font-size:26px;color:#1e293b;">' +
      mentEsc(o.heading) +
      '</h2></td></tr>' +
      '<tr><td style="padding:20px 40px 0;font-family:' +
      font +
      ';font-size:16px;line-height:26px;color:#334155;">' +
      '<p style="margin:0 0 16px;">Olá <strong>' +
      mentEsc(o.nome) +
      '</strong>,</p><p style="margin:0 0 16px;">' +
      o.intro +
      '</p>' +
      '<p style="margin:0 0 8px;font-weight:bold;">Antes da sessão:</p>' +
      '<p style="margin:0 0 6px;">• Teste sua câmera e seu microfone antes de entrar;</p>' +
      '<p style="margin:0 0 6px;">• Entre no link 5 minutos antes do horário marcado;</p>' +
      '<p style="margin:0 0 16px;">• Escolha um ambiente silencioso, sem interrupções.</p></td></tr>' +
      (summary ? '<tr><td style="padding:24px 40px 0;">' + summary + '</td></tr>' : '') +
      (o.cta
        ? '<tr><td align="center" style="padding:32px 40px 8px;"><a href="' +
          mentEsc(o.cta) +
          '" target="_blank" style="display:inline-block;padding:16px 40px;font-family:' +
          font +
          ';font-size:17px;font-weight:bold;color:#0f172a;background-color:#facc15;text-decoration:none;border-radius:10px;">Entrar na mentoria</a></td></tr>'
        : '') +
      '<tr><td style="padding:16px 40px 32px;font-family:' +
      font +
      ';font-size:12px;color:#94a3b8;border-top:1px solid #e2e8f0;margin-top:16px;"><p style="margin:16px 0 0;">Educação SST LTDA — CNPJ 56.009.540/0001-90 — Dúvidas: assinante@educacaosst.com.br</p></td></tr>' +
      '</table></td></tr></table></body></html>'
    )
  }
  // Monta os dados da sessão a partir do booking (mentorado, mentor, título, link).
  function mentOpcoes(bk) {
    var o = {
      mentoradoNome: '',
      mentoradoEmail: '',
      mentorNome: '',
      mentorEmail: '',
      mentorshipTitulo: '',
      meetLink: String(bk.getString('meet_link') || ''),
      startAt: String(bk.getString('start_at') || ''),
    }
    try {
      var u = $app.findRecordById('users', String(bk.getString('user') || ''))
      try {
        o.mentoradoNome = String(u.getString('name') || '')
      } catch (_) {}
      try {
        o.mentoradoEmail = String(u.getString('email') || '').trim()
      } catch (_) {
        o.mentoradoEmail = String(u.email() || '').trim()
      }
    } catch (eu) {
      console.error(
        '[mentoria-lembretes] usuário da reserva ' + bk.id + ' não encontrado: ' + eu.message,
      )
    }
    try {
      var m = $app.findRecordById('mentors', String(bk.getString('mentor') || ''))
      o.mentorNome = String(m.getString('name') || '')
      o.mentorEmail = String(m.getString('email') || '').trim()
    } catch (em) {
      console.error(
        '[mentoria-lembretes] mentor da reserva ' + bk.id + ' não encontrado: ' + em.message,
      )
    }
    try {
      var msId = String(bk.getString('mentorship') || '')
      if (msId)
        o.mentorshipTitulo = String(
          $app.findRecordById('mentorships', msId).getString('title') || '',
        )
    } catch (_) {}
    return o
  }
  function mentResumo(o) {
    return [
      { label: 'Data e horário', value: mentDataLonga(o.startAt) },
      { label: 'Duração', value: '60 minutos' },
      { label: 'Mentor(a)', value: o.mentorNome || '—' },
      { label: 'Link da reunião', value: o.meetLink || '—' },
    ]
  }
  // Envia o lembrete (mentorado + mentor). Devolve true se TODOS os envios ok.
  function mentEnviarLembrete(bk, tipo) {
    var o = mentOpcoes(bk)
    var userRel = String(bk.getString('user') || '')
    var erros = []
    var eh24 = tipo === '24h'
    var badge = eh24 ? 'LEMBRETE — AMANHÃ' : 'LEMBRETE — COMEÇA EM 1H'
    var icon = '⏰'
    var heading = eh24 ? 'Sua mentoria é amanhã!' : 'Sua mentoria começa em 1 hora!'
    var introMentorado = eh24
      ? 'Sua sessão de mentoria é <strong>amanhã</strong>. Reserve um tempo para testar câmera e microfone e confira o link da reunião:'
      : 'Sua sessão de mentoria começa em <strong>1 hora</strong>. Se ainda não fez, teste câmera e microfone e entre com antecedência:'
    var introMentor = eh24
      ? 'Sua sessão de mentoria é <strong>amanhã</strong>. Dados da sessão:'
      : 'Sua sessão de mentoria começa em <strong>1 hora</strong>. Dados da sessão:'
    var sufixoData = ' — ' + mentDataCurta(o.startAt) + ' — Educação SST'
    var okTudo = true
    if (o.mentoradoEmail) {
      try {
        var htmlM = mentShell({
          badge: badge,
          heading: heading,
          nome: o.mentoradoNome || 'Mentorado',
          intro: introMentorado,
          summaryRows: mentResumo(o),
          cta: o.meetLink,
        })
        var rM = mentBrevo(
          o.mentoradoEmail,
          o.mentoradoNome,
          (eh24 ? 'Lembrete: sua mentoria é amanhã' : 'Lembrete: sua mentoria começa em 1 hora') +
            sufixoData,
          htmlM,
        )
        mentLogar(
          eh24 ? 'mentoria_lembrete24h' : 'mentoria_lembrete1h',
          o.mentoradoEmail,
          o.mentoradoNome,
          rM.ok,
          userRel,
          rM.erro,
        )
        if (!rM.ok) {
          okTudo = false
          erros.push('mentorado: ' + rM.erro)
        }
      } catch (eM) {
        okTudo = false
        erros.push('mentorado: ' + eM.message)
        mentLogar(
          eh24 ? 'mentoria_lembrete24h' : 'mentoria_lembrete1h',
          o.mentoradoEmail,
          o.mentoradoNome,
          false,
          userRel,
          eM.message,
        )
      }
    }
    if (o.mentorEmail) {
      try {
        var htmlT = mentShell({
          badge: badge,
          heading: heading,
          nome: o.mentorNome || 'Mentor',
          intro: introMentor,
          summaryRows: mentResumo(o),
          cta: o.meetLink,
        })
        var rT = mentBrevo(
          o.mentorEmail,
          o.mentorNome,
          (eh24 ? 'Lembrete: mentoria amanhã' : 'Lembrete: mentoria começa em 1 hora') + sufixoData,
          htmlT,
        )
        mentLogar(
          eh24 ? 'mentoria_lembrete24h' : 'mentoria_lembrete1h',
          o.mentorEmail,
          o.mentorNome,
          rT.ok,
          null,
          rT.erro,
        )
        if (!rT.ok) {
          okTudo = false
          erros.push('mentor: ' + rT.erro)
        }
      } catch (eT) {
        okTudo = false
        erros.push('mentor: ' + eT.message)
        mentLogar(
          eh24 ? 'mentoria_lembrete24h' : 'mentoria_lembrete1h',
          o.mentorEmail,
          o.mentorNome,
          false,
          null,
          eT.message,
        )
      }
    }
    if (erros.length)
      console.error('[mentoria-lembretes] lembrete ' + tipo + ' com falhas: ' + erros.join('; '))
    return okTudo
  }

  // Varre sessões confirmadas na janela pedida e envia UMA vez por flag.
  function varrer(janelaMin, janelaMax, flagCampo, tipo) {
    var enviados = 0
    var falhas = 0
    var off = 0
    for (;;) {
      var pg
      try {
        pg = $app.findRecordsByFilter(
          'mentorship_bookings',
          "status = 'confirmado' && " + flagCampo + ' != true',
          '-created',
          200,
          off,
        )
      } catch (err) {
        console.error('[mentoria-lembretes] falha na busca (' + tipo + '): ' + err.message)
        return
      }
      for (var i = 0; i < pg.length; i++) {
        var bk = pg[i]
        var startMs = Date.parse(String(bk.getString('start_at') || '').replace(' ', 'T'))
        if (isNaN(startMs)) continue
        var diff = startMs - agora
        if (diff < janelaMin || diff > janelaMax) continue
        // Só faz sentido lembrar de sessão com link de Meet gerado.
        var linkOk = String(bk.getString('link_status') || '') === 'ok'
        var meetLink = String(bk.getString('meet_link') || '').trim()
        if (!linkOk || !meetLink) {
          console.log(
            '[mentoria-lembretes] booking=' +
              bk.id +
              ' na janela ' +
              tipo +
              ' SEM link Meet — lembrete não enviado (retry do link cuida disso)',
          )
          continue
        }
        try {
          bk.set(flagCampo, true)
          $app.save(bk)
        } catch (flagErr) {
          console.error(
            '[mentoria-lembretes] falha ao marcar ' +
              flagCampo +
              ' booking=' +
              bk.id +
              ': ' +
              flagErr.message,
          )
          continue
        }
        var okEnvio = mentEnviarLembrete(bk, tipo)
        if (okEnvio) {
          enviados++
          console.log(
            '[mentoria-lembretes] lembrete ' +
              tipo +
              ' enviado (booking=' +
              bk.id +
              ', início ' +
              String(bk.getString('start_at')) +
              ')',
          )
        } else {
          falhas++
          // falha no envio: devolve a flag para tentar de novo no próximo tick
          try {
            bk.set(flagCampo, false)
            $app.save(bk)
          } catch (_) {}
        }
      }
      if (pg.length < 200) break
      off += 200
    }
    if (enviados > 0 || falhas > 0) {
      console.log(
        '[mentoria-lembretes] tipo=' + tipo + ' enviados=' + enviados + ' falhas=' + falhas,
      )
    }
  }

  varrer(d24min, d24max, flagCampo24, '24h')
  varrer(d1min, d1max, flagCampo1, '1h')
})

// (2) RETRY DO LINK MEET — a cada 10 min; máx. 5 tentativas; na 5ª falha
// seguidas alerta o admin por e-mail (Brevo). Toda a lógica Meet INLINE
// (mesmo comportamento do BLOCO 5 do ipag_webhook.js).
cronAdd('mentoria_retry_link', '*/10 * * * *', function () {
  var MAX_TENTATIVAS = 5

  function logAppend(rec, entrada) {
    try {
      var atual = []
      try {
        var raw = String(rec.getString('log_integracao') || '').trim()
        if (raw !== '' && raw !== '[]' && raw !== 'null') {
          var parsed = JSON.parse(raw)
          if (parsed && typeof parsed === 'object' && parsed.length) atual = parsed
        }
      } catch (_) {
        atual = []
      }
      atual.push(entrada)
      while (atual.length > 30) atual.shift()
      try {
        rec.set('log_integracao', atual)
      } catch (setArrErr) {
        rec.set('log_integracao', JSON.stringify(atual))
      }
    } catch (lgErr) {
      console.error('[mentoria-retry] falha ao registrar log_integracao: ' + lgErr.message)
    }
  }
  function obterTokenGoogle() {
    var st = $app.store()
    try {
      var hit = st.get('google_meet_token')
      if (hit && hit.exp && hit.exp > Date.now() && hit.v) return hit.v
    } catch (_) {}
    var clientId = String(
      $secrets.get('GOOGLE_CLIENT_ID') || $os.getenv('GOOGLE_CLIENT_ID') || '',
    ).trim()
    var clientSecret = String(
      $secrets.get('GOOGLE_CLIENT_SECRET') || $os.getenv('GOOGLE_CLIENT_SECRET') || '',
    ).trim()
    var refreshToken = String(
      $secrets.get('GOOGLE_REFRESH_TOKEN') || $os.getenv('GOOGLE_REFRESH_TOKEN') || '',
    ).trim()
    if (!clientId || !clientSecret || !refreshToken) {
      console.error(
        '[mentoria-retry] credencial Google ausente (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN) — sem valor logado',
      )
      throw new Error('credenciais Google ausentes')
    }
    var tokenBody =
      'grant_type=' +
      encodeURIComponent('refresh_token') +
      '&client_id=' +
      encodeURIComponent(clientId) +
      '&client_secret=' +
      encodeURIComponent(clientSecret) +
      '&refresh_token=' +
      encodeURIComponent(refreshToken)
    var tokenRes = $http.send({
      url: 'https://oauth2.googleapis.com/token',
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody,
      timeout: 15,
    })
    if (tokenRes.statusCode < 200 || tokenRes.statusCode >= 300) {
      throw new Error('token endpoint HTTP ' + tokenRes.statusCode)
    }
    var tok = tokenRes.json
    if (!tok || !tok.access_token) throw new Error('resposta de token sem access_token')
    var expiresIn = Number(tok.expires_in) || 3600
    try {
      st.set('google_meet_token', {
        v: String(tok.access_token),
        exp: Date.now() + (expiresIn - 300) * 1000,
      })
    } catch (_) {}
    return String(tok.access_token)
  }
  function spinSleep(ms) {
    var t0 = Date.now()
    while (Date.now() - t0 < ms) {
      // espera ocupada (JSVM não tem sleep)
    }
  }
  function toRfc3339(v) {
    var s = String(v || '').trim()
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)) {
      return s.replace(' ', 'T')
    }
    return s
  }
  // Cria o evento Meet. @param sess {bookingId, mentoradoNome, mentoradoEmail,
  // mentorNome, mentorEmail, startIso, endIso}
  function criarEvento(sess) {
    try {
      var calendarId = String(
        $secrets.get('GOOGLE_CALENDAR_ID') || $os.getenv('GOOGLE_CALENDAR_ID') || 'primary',
      ).trim()
      var token = obterTokenGoogle()
      var attendees = []
      if (sess.mentorEmail) attendees.push({ email: sess.mentorEmail })
      if (sess.mentoradoEmail) attendees.push({ email: sess.mentoradoEmail })
      var evento = {
        summary: 'Mentoria Educação SST — ' + String(sess.mentoradoNome || 'Mentorado'),
        description:
          'Sessão de mentoria da plataforma Educação SST.\n\n' +
          'Mentor: ' +
          (sess.mentorNome || '—') +
          '\n' +
          'Mentorado: ' +
          (sess.mentoradoNome || '—') +
          '\n' +
          'Duração: 60 minutos\n' +
          'Plataforma: https://www.educacaosst.com.br',
        start: { dateTime: toRfc3339(sess.startIso), timeZone: 'America/Sao_Paulo' },
        end: { dateTime: toRfc3339(sess.endIso), timeZone: 'America/Sao_Paulo' },
        attendees: attendees,
        conferenceData: {
          createRequest: {
            requestId: String(sess.bookingId),
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
        guestsCanInviteOthers: false,
        guestsCanSeeOtherGuests: true,
      }
      var evUrl =
        'https://www.googleapis.com/calendar/v3/calendars/' +
        encodeURIComponent(calendarId) +
        '/events?conferenceDataVersion=1&sendUpdates=all'
      var evRes = $http.send({
        url: evUrl,
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(evento),
        timeout: 20,
      })
      if (evRes.statusCode < 200 || evRes.statusCode >= 300) {
        return { ok: false, erro: 'calendar events HTTP ' + evRes.statusCode }
      }
      var data = evRes.json || {}
      var meetLink = String(data.hangoutLink || '')
      var tent = 0
      while (!meetLink && data.id && tent < 3) {
        spinSleep(3000)
        tent++
        try {
          var g = $http.send({
            url:
              'https://www.googleapis.com/calendar/v3/calendars/' +
              encodeURIComponent(calendarId) +
              '/events/' +
              encodeURIComponent(data.id),
            method: 'GET',
            headers: { Authorization: 'Bearer ' + token },
            timeout: 15,
          })
          if (g.statusCode >= 200 && g.statusCode < 300) {
            var gd = g.json || {}
            if (gd.hangoutLink) {
              meetLink = String(gd.hangoutLink)
              if (gd.htmlLink) data.htmlLink = gd.htmlLink
            }
          }
        } catch (_) {}
      }
      return {
        ok: true,
        eventId: String(data.id || ''),
        meetLink: meetLink,
        htmlLink: String(data.htmlLink || ''),
      }
    } catch (evErr) {
      var evMsg = String(evErr && evErr.message ? evErr.message : evErr)
      return { ok: false, erro: evMsg }
    }
  }
  function alertarAdmin(bkId, motivo) {
    try {
      var key = String($secrets.get('BREVO_API_KEY') || $os.getenv('BREVO_API_KEY') || '').trim()
      if (!key) {
        console.error(
          '[mentoria-retry] BREVO_API_KEY ausente — alerta NÃO enviado (booking=' + bkId + ')',
        )
        return
      }
      var html =
        '<p style="font-family:Arial,sans-serif;font-size:15px;color:#334155;">O link Google Meet da mentoria <strong>booking ' +
        mentEscHtml(bkId) +
        '</strong> não pôde ser criado após <strong>' +
        MAX_TENTATIVAS +
        ' tentativas</strong>.</p>' +
        '<p style="font-family:Arial,sans-serif;font-size:15px;color:#334155;">Motivo do último erro: <code>' +
        mentEscHtml(motivo) +
        '</code></p>' +
        '<p style="font-family:Arial,sans-serif;font-size:15px;color:#334155;">Ação manual: gerar o link no painel (Admin → Mentorias) ou verificar as credenciais Google.</p>'
      var res = $http.send({
        url: 'https://api.brevo.com/v3/smtp/email',
        method: 'POST',
        headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: 'Educação SST', email: 'mentoria@educacaosst.com.br' },
          to: [{ email: 'mateus@educacaosst.com.br', name: 'Mateus' }],
          subject: '[ALERTA] Link Meet da mentoria falhou 5x — booking ' + bkId,
          htmlContent:
            '<!DOCTYPE html><html lang="pt-BR"><body style="margin:0;background:#f1f5f9;padding:24px;">' +
            '<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;">' +
            '<div style="height:6px;background:#DC2626;"></div>' +
            '<div style="padding:28px 32px;">' +
            '<h2 style="margin:0 0 16px;font-family:Arial,sans-serif;color:#1e293b;font-size:22px;">⚠️ Falha no link Meet da mentoria</h2>' +
            html +
            '</div></div></body></html>',
        }),
        timeout: 20,
      })
      if (res.statusCode >= 200 && res.statusCode < 300) {
        console.log('[mentoria-retry] alerta de falha enviado ao admin (booking=' + bkId + ')')
      } else {
        console.error(
          '[mentoria-retry] alerta ao admin falhou: Brevo HTTP ' +
            res.statusCode +
            ' (booking=' +
            bkId +
            ')',
        )
      }
    } catch (alErr) {
      console.error('[mentoria-retry] erro ao alertar admin: ' + alErr.message)
    }
  }
  function mentEscHtml(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  var tentou = 0
  var okCount = 0
  var alerts = 0
  var off = 0
  for (;;) {
    var pg
    try {
      pg = $app.findRecordsByFilter(
        'mentorship_bookings',
        "link_status = 'erro_link' && (status = 'confirmado' || status = 'vendido') && meet_tentativas < " +
          MAX_TENTATIVAS,
        '-created',
        50,
        off,
      )
    } catch (err) {
      console.error('[mentoria-retry] falha na busca: ' + err.message)
      return
    }
    for (var i = 0; i < pg.length; i++) {
      var bk = pg[i]
      // Idempotência: já tem evento? só corrige o status.
      var jaTem = ''
      try {
        jaTem = String(bk.getString('google_event_id') || '').trim()
      } catch (_) {}
      if (jaTem) {
        try {
          bk.set('link_status', 'ok')
          $app.save(bk)
          console.log(
            '[mentoria-retry] booking=' +
              bk.id +
              ' já tem google_event_id — link_status corrigido para ok',
          )
        } catch (fxErr) {
          console.error(
            '[mentoria-retry] falha ao corrigir link_status booking=' +
              bk.id +
              ': ' +
              fxErr.message,
          )
        }
        continue
      }
      var sess = {
        bookingId: bk.id,
        mentoradoNome: '',
        mentoradoEmail: '',
        mentorNome: '',
        mentorEmail: '',
        startIso: String(bk.getString('start_at') || ''),
        endIso: String(bk.getString('end_at') || ''),
      }
      try {
        var u = $app.findRecordById('users', String(bk.getString('user') || ''))
        try {
          sess.mentoradoNome = String(u.getString('name') || '')
        } catch (_) {}
        try {
          sess.mentoradoEmail = String(u.getString('email') || '').trim()
        } catch (_) {
          sess.mentoradoEmail = String(u.email() || '').trim()
        }
      } catch (eu) {
        console.error(
          '[mentoria-retry] usuário da reserva ' + bk.id + ' não encontrado: ' + eu.message,
        )
      }
      try {
        var m = $app.findRecordById('mentors', String(bk.getString('mentor') || ''))
        sess.mentorNome = String(m.getString('name') || '')
        sess.mentorEmail = String(m.getString('email') || '').trim()
      } catch (em) {
        console.error(
          '[mentoria-retry] mentor da reserva ' + bk.id + ' não encontrado: ' + em.message,
        )
      }
      if (!sess.startIso || !sess.endIso) {
        console.error(
          '[mentoria-retry] booking=' + bk.id + ' sem start_at/end_at — não é possível criar Meet',
        )
        continue
      }
      tentou++
      var resultado = criarEvento(sess)
      var tentAtual = 0
      try {
        tentAtual = Number(bk.getInt('meet_tentativas') || 0)
      } catch (giErr) {
        try {
          tentAtual = Number(bk.getString('meet_tentativas') || 0) || 0
        } catch (gsErr) {
          tentAtual = 0
        }
      }
      var novaTent = (isNaN(tentAtual) ? 0 : tentAtual) + 1
      if (resultado && resultado.ok && resultado.meetLink) {
        try {
          bk.set('meet_link', String(resultado.meetLink || ''))
          bk.set('google_event_id', String(resultado.eventId || ''))
          try {
            bk.set('event_html_link', String(resultado.htmlLink || ''))
          } catch (_) {}
          bk.set('link_status', 'ok')
          bk.set('meet_tentativas', novaTent)
          $app.save(bk)
          logAppend(bk, {
            when: new Date().toISOString(),
            acao: 'retry_cron',
            ok: true,
            evento: String(resultado.eventId || ''),
          })
          $app.save(bk)
          okCount++
          console.log(
            '[mentoria-retry] booking=' +
              bk.id +
              ' Meet criado no retry ' +
              novaTent +
              ' (event=' +
              String(resultado.eventId || '') +
              ')',
          )
        } catch (svErr) {
          console.error('[mentoria-retry] falha ao salvar booking=' + bk.id + ': ' + svErr.message)
        }
      } else {
        var motivo = String((resultado && resultado.erro) || 'erro desconhecido')
        try {
          bk.set('meet_tentativas', novaTent)
          $app.save(bk)
          logAppend(bk, {
            when: new Date().toISOString(),
            acao: 'retry_cron',
            ok: false,
            erro: motivo,
            tentativa: novaTent,
          })
          $app.save(bk)
        } catch (svErr2) {
          console.error(
            '[mentoria-retry] falha ao registrar tentativa booking=' +
              bk.id +
              ': ' +
              svErr2.message,
          )
        }
        console.error(
          '[mentoria-retry] booking=' +
            bk.id +
            ' retry ' +
            novaTent +
            '/' +
            MAX_TENTATIVAS +
            ' falhou: ' +
            motivo,
        )
        if (novaTent >= MAX_TENTATIVAS) {
          alerts++
          alertarAdmin(bk.id, motivo)
        }
      }
    }
    if (pg.length < 50) break
    off += 50
  }
  if (tentou > 0) {
    console.log('[mentoria-retry] tentativas=' + tentou + ' ok=' + okCount + ' alertas=' + alerts)
  }
})

// (3) EXPIRAÇÃO DE RESERVA TEMPORÁRIA — a cada 5 min: reserva 'reservado'
// (aguardando pagamento) com expires_at no passado há mais de 30 min → slot
// volta a 'livre' e reserva vira 'cancelado' (nada é apagado). NUNCA toca
// reserva cujo pagamento já foi confirmado (status 'confirmado').
cronAdd('mentoria_expira_reserva', '*/5 * * * *', function () {
  var agora = Date.now()
  var expirados = 0
  var falhas = 0
  var off = 0
  for (;;) {
    var pg
    try {
      pg = $app.findRecordsByFilter(
        'mentorship_bookings',
        "status = 'reservado' && expires_at != ''",
        '-created',
        100,
        off,
      )
    } catch (err) {
      console.error('[mentoria-expira] falha na busca: ' + err.message)
      return
    }
    for (var i = 0; i < pg.length; i++) {
      var bk = pg[i]
      var expMs = Date.parse(String(bk.getString('expires_at') || '').replace(' ', 'T'))
      // Tolerância extra de 30 min sobre a janela de reserva: expira só quando
      // está claramente vencida (evita corrida com o webhook iPag).
      if (isNaN(expMs) || expMs > agora - 30 * 60 * 1000) continue
      // Re-ler o registro: se o pagamento confirmou entre a busca e agora,
      // o status mudou para 'confirmado' — NÃO expirar.
      var fresco
      try {
        fresco = $app.findRecordById('mentorship_bookings', bk.id)
      } catch (rfErr) {
        console.error('[mentoria-expira] booking ' + bk.id + ' sumiu: ' + rfErr.message)
        continue
      }
      if (String(fresco.getString('status') || '') !== 'reservado') continue

      var slotId = String(fresco.getString('slot') || '')
      var slotLiberado = false
      if (slotId) {
        try {
          var slot = $app.findRecordById('mentorship_slots', slotId)
          // Só libera se o slot AINDA aponta para ESTA reserva e segue
          // 'reservado'. Se já foi 'vendido' por outro pagamento, o BLOCO 5
          // do webhook cuida do reembolso/nota — aqui não mexemos.
          if (
            String(slot.getString('booking') || '') === fresco.id &&
            String(slot.getString('status') || '') === 'reservado'
          ) {
            slot.set('status', 'livre')
            slot.set('booking', '')
            $app.save(slot)
            slotLiberado = true
          } else {
            // slot vendido/bloqueado para outro: só marca a reserva como
            // cancelada, sem tocar o slot.
            slotLiberado = false
          }
        } catch (slErr) {
          console.error(
            '[mentoria-expira] slot ' +
              slotId +
              ' não encontrado p/ booking ' +
              fresco.id +
              ': ' +
              slErr.message,
          )
        }
      }
      try {
        fresco.set('status', 'cancelado')
        try {
          fresco.set(
            'notes',
            'Reserva temporária expirada (pagamento não confirmado em 30 min). Slot liberado.',
          )
        } catch (_) {}
        $app.save(fresco)
        expirados++
        console.log(
          '[mentoria-expira] booking=' +
            fresco.id +
            ' cancelado, slot=' +
            slotId +
            ' ' +
            (slotLiberado ? 'liberado' : 'não mexido (não apontava p/ esta reserva)'),
        )
      } catch (svErr) {
        falhas++
        console.error(
          '[mentoria-expira] falha ao cancelar booking=' + fresco.id + ': ' + svErr.message,
        )
      }
    }
    if (pg.length < 100) break
    off += 100
  }
  if (expirados > 0 || falhas > 0) {
    console.log('[mentoria-expira] expirados=' + expirados + ' falhas=' + falhas)
  }
})

// ---------------------------------------------------------------------------
// (DEBUG TEMPORÁRIO — REMOVER ANTES DO COMMIT) Dry-run da varredura dos 3
// crons: imprime apenas "DRY-RUN [TESTE]: iria fazer X", sem chamar Brevo,
// sem chamar Google, sem save. Protegida por trava tk no query.
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/mentoria-crons-dryrun', function (e) {
  var tk = ''
  try {
    tk = String(e.requestInfo().query.tk || e.request.url.query().get('tk') || '')
  } catch (_) {
    try {
      tk = String(e.request.url.query().get('tk') || '')
    } catch (_2) {
      tk = ''
    }
  }
  var TK = String($secrets.get('MENTORIA_DEBUG_TK') || $os.getenv('MENTORIA_DEBUG_TK') || '').trim()
  if (!TK || tk !== TK) {
    // diagnóstico só com comprimentos — nunca o valor
    console.error('[mentoria-dryrun] trava: tkLen=' + tk.length + ' tkConfLen=' + TK.length)
    e.json(404, { error: 'not found' })
    return
  }
  var agora = Date.now()
  console.log(
    'DRY-RUN [TESTE]: === rota mentoria-crons-dryrun chamada — nenhuma ação real será feita ===',
  )

  // ---- CRON 1: lembretes 24h/1h (mesma varredura, só imprime) ----
  try {
    var d24min = 23.5 * 3600 * 1000
    var d24max = 24.5 * 3600 * 1000
    var d1min = 45 * 60 * 1000
    var d1max = 75 * 60 * 1000
    var janelas = [
      { campo: 'lembrete_24h_enviado', tipo: '24h', jmin: d24min, jmax: d24max },
      { campo: 'lembrete_1h_enviado', tipo: '1h', jmin: d1min, jmax: d1max },
    ]
    console.log(
      'DRY-RUN [TESTE]: cron mentoria_lembretes — varrendo mentorship_bookings status=confirmado',
    )
    for (var j = 0; j < janelas.length; j++) {
      var jan = janelas[j]
      var off1 = 0
      var achou1 = 0
      for (;;) {
        var pg1 = $app.findRecordsByFilter(
          'mentorship_bookings',
          "status = 'confirmado' && " + jan.campo + ' != true',
          '-created',
          200,
          off1,
        )
        for (var i1 = 0; i1 < pg1.length; i1++) {
          var bk1 = pg1[i1]
          var startMs1 = Date.parse(String(bk1.getString('start_at') || '').replace(' ', 'T'))
          if (isNaN(startMs1)) continue
          var diff1 = startMs1 - agora
          if (diff1 < jan.jmin || diff1 > jan.jmax) continue
          achou1++
          var linkOk = String(bk1.getString('link_status') || '') === 'ok'
          var meetLink = String(bk1.getString('meet_link') || '').trim()
          if (!linkOk || !meetLink) {
            console.log(
              'DRY-RUN [TESTE]: lembrete ' +
                jan.tipo +
                ' — booking=' +
                bk1.id +
                ' SEM link Meet — iria PULAR (retry do link cuida)',
            )
          } else {
            var dest1 = ''
            try {
              var u1 = $app.findRecordById('users', String(bk1.getString('user') || ''))
              dest1 = String(u1.getString('email') || '')
            } catch (_) {}
            console.log(
              'DRY-RUN [TESTE]: iria ENVIAR lembrete ' +
                jan.tipo +
                ' — booking=' +
                bk1.id +
                ' start=' +
                String(bk1.getString('start_at')) +
                ' mentorado=' +
                dest1 +
                ' (+cópia ao mentor; gravaria email_logs e marcaria ' +
                jan.campo +
                '=true)',
            )
          }
        }
        if (pg1.length < 200) break
        off1 += 200
      }
      if (achou1 === 0)
        console.log('DRY-RUN [TESTE]: lembretes ' + jan.tipo + ' — nenhuma sessão na janela agora')
    }
  } catch (dryE1) {
    console.error('DRY-RUN [TESTE]: erro no dry-run dos lembretes: ' + dryE1.message)
  }

  // ---- CRON 2: retry do link Meet (mesma varredura, só imprime) ----
  try {
    console.log(
      'DRY-RUN [TESTE]: cron mentoria_retry_link — varrendo mentorship_bookings link_status=erro_link',
    )
    var off2 = 0
    var achou2 = 0
    for (;;) {
      var pg2 = $app.findRecordsByFilter(
        'mentorship_bookings',
        "link_status = 'erro_link' && (status = 'confirmado' || status = 'vendido') && meet_tentativas < 5",
        '-created',
        50,
        off2,
      )
      for (var i2 = 0; i2 < pg2.length; i2++) {
        var bk2 = pg2[i2]
        var jaTem2 = ''
        try {
          jaTem2 = String(bk2.getString('google_event_id') || '').trim()
        } catch (_) {}
        if (jaTem2) {
          console.log(
            'DRY-RUN [TESTE]: iria CORRIGIR link_status→ok (sem criar evento) — booking=' + bk2.id,
          )
          continue
        }
        achou2++
        var dest2 = ''
        try {
          var u2 = $app.findRecordById('users', String(bk2.getString('user') || ''))
          dest2 = String(u2.getString('email') || '')
        } catch (_) {}
        console.log(
          'DRY-RUN [TESTE]: iria CRIAR evento Google Meet (hangoutLink) — booking=' +
            bk2.id +
            ' start=' +
            String(bk2.getString('start_at')) +
            ' mentorado=' +
            dest2 +
            ' (tentativa ' +
            (Number(bk2.getInt('meet_tentativas') || 0) + 1) +
            '/5)',
        )
      }
      if (pg2.length < 50) break
      off2 += 50
    }
    if (achou2 === 0)
      console.log('DRY-RUN [TESTE]: retry Meet — nenhum booking com erro_link elegível agora')
  } catch (dryE2) {
    console.error('DRY-RUN [TESTE]: erro no dry-run do retry: ' + dryE2.message)
  }

  // ---- CRON 3: expiração de reserva temporária (mesma varredura, só imprime) ----
  try {
    console.log(
      'DRY-RUN [TESTE]: cron mentoria_expira_reserva — varrendo mentorship_bookings status=reservado',
    )
    var off3 = 0
    var achou3 = 0
    for (;;) {
      var pg3 = $app.findRecordsByFilter(
        'mentorship_bookings',
        "status = 'reservado' && expires_at != ''",
        '-created',
        100,
        off3,
      )
      for (var i3 = 0; i3 < pg3.length; i3++) {
        var bk3 = pg3[i3]
        var expMs3 = Date.parse(String(bk3.getString('expires_at') || '').replace(' ', 'T'))
        if (isNaN(expMs3) || expMs3 > agora - 30 * 60 * 1000) continue
        achou3++
        console.log(
          'DRY-RUN [TESTE]: iria EXPIRAR reserva — booking=' +
            bk3.id +
            ' expires_at=' +
            String(bk3.getString('expires_at')) +
            ' → status cancelado + slot ' +
            String(bk3.getString('slot') || '—') +
            ' liberado (se ainda apontar para ela e seguir reservado)',
        )
      }
      if (pg3.length < 100) break
      off3 += 100
    }
    if (achou3 === 0)
      console.log('DRY-RUN [TESTE]: expiração — nenhuma reserva temporária vencida agora')
  } catch (dryE3) {
    console.error('DRY-RUN [TESTE]: erro no dry-run da expiração: ' + dryE3.message)
  }

  console.log(
    'DRY-RUN [TESTE]: === fim da varredura — nenhuma ação real (sem Brevo, sem Google, sem save) ===',
  )
  e.json(200, { ok: true, dryrun: true })
})
