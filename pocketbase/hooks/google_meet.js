// ---------------------------------------------------------------------------
// google_meet.js — integração Google Calendar + Google Meet (mentoria).
//
// Cria o evento da sessão com conferência Meet e devolve os links. Consumido
// por ipag_webhook.js (BLOCO 5) e pelo cron de retry (mentorship_meet_retry.js).
//
// PADRÃO DO PROJETO (pricing_lib/magazine_lib/contract_utils): funções
// top-level NOMEADAS, visíveis dentro de callbacks de OUTROS arquivos do mesmo
// pb_hooks sem require. Nada aqui referencia segredo em log.
//
// SEGREDS: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN,
// GOOGLE_CALENDAR_ID — lidos só no backend ($secrets.get/$os.getenv, .trim()).
// Se algum vier vazio → erro retornado ao chamador (que marca erro_link) e
// console.error SEM valor. NUNCA logar valor de segredo.
//
// Token de acesso em cache em $app.store() até ~55 min (expires_in - 5 min).
// ---------------------------------------------------------------------------

/** Espera ocupada (a JSVM não tem sleep); usar em doses pequenas. */
function meetSpinSleep(ms) {
  var t0 = Date.now()
  while (Date.now() - t0 < ms) {
    // espera
  }
}

/**
 * Access token do Google (refresh_token → token endpoint), com cache em
 * $app.store() até ~55 min. Lança erro (mensagem sem segredos) se falhar.
 * @returns {string}
 */
function meetObterTokenGoogle() {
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
      '[google-meet] credencial Google ausente (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN) — sem valor logado',
    )
    throw new Error('credenciais Google ausentes')
  }

  var body =
    'grant_type=' +
    encodeURIComponent('refresh_token') +
    '&client_id=' +
    encodeURIComponent(clientId) +
    '&client_secret=' +
    encodeURIComponent(clientSecret) +
    '&refresh_token=' +
    encodeURIComponent(refreshToken)

  var res = $http.send({
    url: 'https://oauth2.googleapis.com/token',
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body,
    timeout: 15,
  })
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error('token endpoint HTTP ' + res.statusCode)
  }
  var tok = res.json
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

/**
 * Anexa uma entrada à trilha log_integracao (json) do booking, limitada às
 * últimas 30, sem lançar erro (auditoria não pode quebrar o fluxo).
 * @param {Record} rec mentorship_bookings
 * @param {Object} entrada
 */
function meetLogAppend(rec, entrada) {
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
  } catch (err) {
    console.error('[google-meet] falha ao registrar log_integracao: ' + err.message)
  }
}

/**
 * Cria o evento com conferência Meet na agenda do Google Calendar.
 * @param {Object} sessao { bookingId, mentoradoNome, mentoradoEmail,
 *   mentorNome, mentorEmail, startIso, endIso } — datas ISO com offset (ex.:
 *   '2026-01-15 14:00:00.000Z' vindo do slot serve como dateTime).
 * @returns {{ok:boolean, eventId?:string, meetLink?:string, htmlLink?:string, erro?:string}}
 */
function meetCriarEvento(sessao) {
  try {
    var calendarId = String(
      $secrets.get('GOOGLE_CALENDAR_ID') || $os.getenv('GOOGLE_CALENDAR_ID') || 'primary',
    ).trim()
    var token = meetObterTokenGoogle()

    var attendees = []
    if (sessao.mentorEmail) attendees.push({ email: sessao.mentorEmail })
    if (sessao.mentoradoEmail) attendees.push({ email: sessao.mentoradoEmail })

    // Google Calendar exige RFC3339: '2026-12-21 17:00:00.000Z' (formato do
    // start_at dos slots, com espaço) é rejeitado com HTTP 400 — trocar ' '→'T'.
    function meetToRfc3339(v) {
      var s = String(v || '').trim()
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)) {
        return s.replace(' ', 'T')
      }
      return s
    }
    var evento = {
      summary: 'Mentoria Educação SST — ' + String(sessao.mentoradoNome || 'Mentorado'),
      description:
        'Sessão de mentoria da plataforma Educação SST.\n\n' +
        'Mentor: ' +
        (sessao.mentorNome || '—') +
        '\n' +
        'Mentorado: ' +
        (sessao.mentoradoNome || '—') +
        '\n' +
        'Duração: 60 minutos\n' +
        'Plataforma: https://www.educacaosst.com.br',
      start: { dateTime: meetToRfc3339(sessao.startIso), timeZone: 'America/Sao_Paulo' },
      end: { dateTime: meetToRfc3339(sessao.endIso), timeZone: 'America/Sao_Paulo' },
      attendees: attendees,
      conferenceData: {
        createRequest: {
          requestId: String(sessao.bookingId),
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      },
      guestsCanInviteOthers: false,
      guestsCanSeeOtherGuests: true,
    }

    // sendUpdates configurável (default 'all'): o teste [TESTE] usa 'none'
    // para não disparar convite real de agenda.
    var sendUpdates = String(sessao.sendUpdates || 'all')
    var baseUrl =
      'https://www.googleapis.com/calendar/v3/calendars/' +
      encodeURIComponent(calendarId) +
      '/events?conferenceDataVersion=1&sendUpdates=' +
      encodeURIComponent(sendUpdates)
    var res = $http.send({
      url: baseUrl,
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(evento),
      timeout: 20,
    })
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { ok: false, erro: 'calendar events HTTP ' + res.statusCode }
    }
    var data = res.json || {}
    var meetLink = String(data.hangoutLink || '')

    // Se a conferência não veio pronta, busca o evento de novo (até 3x, 3s).
    var tent = 0
    while (!meetLink && data.id && tent < 3) {
      meetSpinSleep(3000)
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
  } catch (err) {
    var msg = String(err && err.message ? err.message : err)
    return { ok: false, erro: msg }
  }
}
