// ---------------------------------------------------------------------------
// mentorship_cancelar.js — POST /backend/v1/mentorias/cancelar (ROTA 1)
// Cancelamento da própria reserva pelo mentorado (ou admin).
//
// Body: { booking_id }
//   · valida posse (booking.user = auth.id) OU role admin;
//   · idempotente: reserva já 'cancelado' responde ok sem refazer nada;
//   · só aceita status 'confirmado' ou 'reservado';
//   · mentorado não-admin: só até 24h antes da sessão (admin sempre pode);
//   · DELETE do evento no Google Calendar com sendUpdates=all (convite cai
//     na agenda de todos os participantes) quando google_event_id existe;
//   · slot volta a 'livre' (só se ainda aponta para ESTA reserva);
//   · reserva vira 'cancelado' + log_integracao (sem segredos).
//
// CONVENÇÃO JSVM: toda a lógica INLINE dentro do callback (declarações
// top-level de outro arquivo NÃO são visíveis neste runtime). Sem imports.
// ---------------------------------------------------------------------------

routerAdd(
  'POST',
  '/backend/v1/mentorias/cancelar',
  (e) => {
    var body = e.requestInfo().body || {}
    var userId = e.auth ? e.auth.id : ''
    if (!userId) throw new UnauthorizedError('Sessão expirada. Faça login novamente.')

    var isAdmin = false
    try {
      isAdmin = String(e.auth.getString('role') || '') === 'admin'
    } catch (_) {}

    var bookingId = String(body.booking_id || '').trim()
    if (!bookingId) throw new BadRequestError('Informe booking_id.')

    var bk = null
    try {
      bk = $app.findRecordById('mentorship_bookings', bookingId)
    } catch (_) {
      throw new NotFoundError('Reserva não encontrada.')
    }

    var dono = String(bk.getString('user') || '')
    if (dono !== userId && !isAdmin) {
      throw new ForbiddenError('Você não tem permissão para cancelar esta reserva.')
    }

    var status = ''
    try {
      status = String(bk.getString('status') || '')
    } catch (_) {}

    // Idempotência: já cancelada => ok, nada a fazer.
    if (status === 'cancelado') {
      return e.json(200, { ok: true, ja_cancelado: true })
    }
    if (status !== 'confirmado' && status !== 'reservado') {
      throw new BadRequestError(
        'Esta reserva não pode mais ser cancelada (status: ' + status + ').',
      )
    }

    // Regra das 24h (o admin pode cancelar a qualquer momento).
    var startMs = Date.parse(String(bk.getString('start_at') || '').replace(' ', 'T'))
    if (!isAdmin) {
      if (isNaN(startMs) || Date.now() > startMs - 24 * 3600 * 1000) {
        throw new BadRequestError(
          'O cancelamento só é permitido até 24 horas antes do início da sessão.',
        )
      }
    }

    // ---- Google: token + DELETE do evento (inline, igual aos demais hooks) ----
    var eventoDeletado = false
    var eventoErro = ''
    var googleEventId = ''
    try {
      googleEventId = String(bk.getString('google_event_id') || '').trim()
    } catch (_) {}
    if (googleEventId) {
      try {
        var st = $app.store()
        var token = ''
        try {
          var hit = st.get('google_meet_token')
          if (hit && hit.exp && hit.exp > Date.now() && hit.v) token = hit.v
        } catch (_) {}
        if (!token) {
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
          token = String(tok.access_token)
          try {
            st.set('google_meet_token', {
              v: token,
              exp: Date.now() + ((Number(tok.expires_in) || 3600) - 300) * 1000,
            })
          } catch (_) {}
        }
        var calendarId = String(
          $secrets.get('GOOGLE_CALENDAR_ID') || $os.getenv('GOOGLE_CALENDAR_ID') || 'primary',
        ).trim()
        var delUrl =
          'https://www.googleapis.com/calendar/v3/calendars/' +
          encodeURIComponent(calendarId) +
          '/events/' +
          encodeURIComponent(googleEventId) +
          '?sendUpdates=all'
        var delRes = $http.send({
          url: delUrl,
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + token },
          timeout: 20,
        })
        if (delRes.statusCode >= 200 && delRes.statusCode < 300) {
          eventoDeletado = true
        } else if (delRes.statusCode === 404 || delRes.statusCode === 410) {
          // Evento já não existe na agenda — considere cumprido (idempotente).
          eventoDeletado = true
          console.log('[mentoria-cancelar] evento ' + googleEventId + ' já não existia (404/410)')
        } else {
          eventoErro = 'calendar delete HTTP ' + delRes.statusCode
          console.error(
            '[mentoria-cancelar] falha ao deletar evento booking=' + bk.id + ': ' + eventoErro,
          )
        }
      } catch (gErr) {
        eventoErro = String(gErr && gErr.message ? gErr.message : gErr)
        console.error('[mentoria-cancelar] erro Google (booking=' + bk.id + '): ' + eventoErro)
      }
    }

    // ---- Gravação: cancela reserva e libera o slot ----
    var slotLiberado = false
    var slotId = ''
    try {
      slotId = String(bk.getString('slot') || '')
    } catch (_) {}
    if (slotId) {
      try {
        var slot = $app.findRecordById('mentorship_slots', slotId)
        if (
          String(slot.getString('booking') || '') === bk.id &&
          String(slot.getString('status') || '') !== 'livre'
        ) {
          slot.set('status', 'livre')
          slot.set('booking', '')
          $app.save(slot)
          slotLiberado = true
        }
      } catch (slErr) {
        console.error('[mentoria-cancelar] slot ' + slotId + ': ' + slErr.message)
      }
    }

    try {
      bk.set('status', 'cancelado')
      try {
        bk.set(
          'notes',
          'Reserva cancelada pelo ' +
            (isAdmin ? 'admin' : 'aluno') +
            ' em ' +
            new Date().toISOString() +
            '.',
        )
      } catch (_) {}
      // log_integracao (limitado a 30 entradas, sem segredos)
      try {
        var logs = []
        var raw = String(bk.getString('log_integracao') || '').trim()
        if (raw !== '' && raw !== '[]' && raw !== 'null') {
          var parsed = JSON.parse(raw)
          if (parsed && typeof parsed === 'object' && parsed.length) logs = parsed
        }
        logs.push({
          when: new Date().toISOString(),
          acao: 'cancelar',
          ok: eventoErro === '',
          evento: googleEventId,
          evento_deletado: eventoDeletado,
          slot_liberado: slotLiberado,
          erro: eventoErro,
        })
        while (logs.length > 30) logs.shift()
        try {
          bk.set('log_integracao', logs)
        } catch (setArrErr) {
          bk.set('log_integracao', JSON.stringify(logs))
        }
      } catch (_) {}
      $app.save(bk)
    } catch (svErr) {
      console.error('[mentoria-cancelar] falha ao salvar booking=' + bk.id + ': ' + svErr.message)
      return e.json(500, { error: 'Não foi possível cancelar a reserva. Tente novamente.' })
    }

    console.log(
      '[mentoria-cancelar] booking=' +
        bk.id +
        ' cancelado por ' +
        (isAdmin ? 'admin' : 'aluno') +
        ' | evento=' +
        (googleEventId ? (eventoDeletado ? 'deletado' : 'FALHOU: ' + eventoErro) : 'sem evento') +
        ' | slot=' +
        (slotLiberado ? 'liberado' : 'não mexido'),
    )
    return e.json(200, {
      ok: true,
      evento_deletado: eventoDeletado,
      evento_erro: eventoErro,
      slot_liberado: slotLiberado,
    })
  },
  $apis.requireAuth(),
)
