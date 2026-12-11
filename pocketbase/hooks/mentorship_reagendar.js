// ---------------------------------------------------------------------------
// mentorship_reagendar.js — POST /backend/v1/mentorias/reagendar (ROTA 2)
// Reagendamento da própria reserva pelo mentorado (ou admin).
//
// Body: { booking_id, novo_slot_id } OU { booking_id, date, time, mentorship_id }
//   · novo_slot_id: modo direto (admin). date+time+mentorship_id: modo do
//     mentorado — o frontend NUNCA lê mentorship_slots (regra admin-only), então
//     envia data/hora no fuso de Brasília e o SERVIDOR resolve o slot, mesma
//     conversão "Date.UTC - 3h" ± 2 min de tolerância de mentorship_reservar.js.
//   · valida posse (booking.user = auth.id) OU role admin;
//   · só aceita status 'confirmado' ou 'reservado' (idempotente ao repetir:
//     mesmo slot novo => apenas revalida e devolve ok);
//   · mentorado não-admin: só até 24h antes da sessão (admin sempre pode);
//   · PATCH no evento Google mantendo o MESMO meet_link (sendUpdates=all);
//   · libera o slot antigo (se ainda aponta para ESTA reserva) e ocupa o
//     novo (só se 'livre'), dentro de try/catch com rollback no booking;
//   · log_integracao registra a troca (sem segredos).
//
// CONVENÇÃO JSVM: toda a lógica INLINE dentro do callback (declarações
// top-level de outro arquivo NÃO são visíveis neste runtime). Sem imports.
// ---------------------------------------------------------------------------

routerAdd(
  'POST',
  '/backend/v1/mentorias/reagendar',
  (e) => {
    var body = e.requestInfo().body || {}
    var userId = e.auth ? e.auth.id : ''
    if (!userId) throw new UnauthorizedError('Sessão expirada. Faça login novamente.')

    var isAdmin = false
    try {
      isAdmin = String(e.auth.getString('role') || '') === 'admin'
    } catch (_) {}

    var bookingId = String(body.booking_id || '').trim()
    var novoSlotId = String(body.novo_slot_id || '').trim()

    // Modo do mentorado: sem slot_id — resolve por date+time (fuso de Brasília,
    // UTC-3 fixo; mesma conversão de mentorship_reservar.js, ±2 min de tolerância).
    if (novoSlotId === '') {
      var dateStr = String(body.date || '').trim()
      var timeStr = String(body.time || '').trim()
      var mentoriaIdBody = String(body.mentorship_id || '').trim()
      if (!bookingId || !dateStr || !timeStr || !mentoriaIdBody) {
        throw new BadRequestError(
          'Informe booking_id e novo_slot_id OU mentorship_id + date (AAAA-MM-DD) + time (HH:MM).',
        )
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) {
        throw new BadRequestError('Data ou hora em formato inválido (use AAAA-MM-DD e HH:MM).')
      }
      var pDate = dateStr.split('-')
      var pTime = timeStr.split(':')
      var hh = Number(pTime[0])
      var mm = Number(pTime[1])
      var alvoMs =
        Date.UTC(Number(pDate[0]), Number(pDate[1]) - 1, Number(pDate[2]), hh, mm, 0) -
        3 * 3600 * 1000
      if (isNaN(alvoMs) || hh > 23 || mm > 59) {
        throw new BadRequestError('Data ou hora em formato inválido (use AAAA-MM-DD e HH:MM).')
      }
      var toleranciaMs = 2 * 60 * 1000
      var inicioIso = new Date(alvoMs - toleranciaMs).toISOString()
      var fimIso = new Date(alvoMs + toleranciaMs).toISOString()
      var candidatos = []
      try {
        candidatos = $app.findRecordsByFilter(
          'mentorship_slots',
          "mentorship = '" +
            mentoriaIdBody +
            "' && start_at >= '" +
            inicioIso +
            "' && start_at <= '" +
            fimIso +
            "'",
          'start_at',
          50,
          0,
        )
      } catch (fErr) {
        console.error('[reagendar] falha ao buscar slots por date/time: ' + fErr.message)
      }
      for (var c = 0; c < candidatos.length; c++) {
        var candMs = Date.parse(String(candidatos[c].get('start_at') || ''))
        if (!isNaN(candMs) && Math.abs(candMs - alvoMs) <= toleranciaMs) {
          novoSlotId = String(candidatos[c].id || '')
          break
        }
      }
      if (!novoSlotId) {
        throw new NotFoundError('Horário escolhido não existe mais. Escolha outro.')
      }
      console.log(
        '[reagendar] slot resolvido server-side: date=' +
          dateStr +
          ' time=' +
          timeStr +
          ' mentoria=' +
          mentoriaIdBody +
          ' -> slot=' +
          novoSlotId,
      )
    }

    if (!bookingId || !novoSlotId) {
      throw new BadRequestError('Informe booking_id e novo_slot_id.')
    }

    var bk = null
    try {
      bk = $app.findRecordById('mentorship_bookings', bookingId)
    } catch (_) {
      throw new NotFoundError('Reserva não encontrada.')
    }
    if (String(bk.getString('user') || '') !== userId && !isAdmin) {
      throw new ForbiddenError('Você não tem permissão para reagendar esta reserva.')
    }

    var status = ''
    try {
      status = String(bk.getString('status') || '')
    } catch (_) {}
    if (status !== 'confirmado' && status !== 'reservado') {
      throw new BadRequestError(
        'Esta reserva não pode mais ser reagendada (status: ' + status + ').',
      )
    }

    var oldSlotId = ''
    try {
      oldSlotId = String(bk.getString('slot') || '')
    } catch (_) {}
    if (!oldSlotId)
      throw new BadRequestError('Reserva sem slot original — não é possível reagendar.')
    if (oldSlotId === novoSlotId) {
      // Nada a trocar — idempotente.
      return e.json(200, { ok: true, ja_nesse_horario: true, slot: oldSlotId })
    }

    // Regra das 24h (o admin pode reagendar a qualquer momento).
    var startMs = Date.parse(String(bk.getString('start_at') || '').replace(' ', 'T'))
    if (!isAdmin) {
      if (isNaN(startMs) || Date.now() > startMs - 24 * 3600 * 1000) {
        throw new BadRequestError(
          'O reagendamento só é permitido até 24 horas antes do início da sessão.',
        )
      }
    }

    var slotNovo = null
    try {
      slotNovo = $app.findRecordById('mentorship_slots', novoSlotId)
    } catch (_) {
      throw new NotFoundError('Horário escolhido não existe mais. Escolha outro.')
    }
    if (String(slotNovo.getString('status') || '') !== 'livre') {
      throw new ConflictError('Este horário acabou de ser ocupado. Escolha outro.')
    }
    var novoStart = String(slotNovo.getString('start_at') || '')
    var novoEnd = novoStart
    try {
      var dur =
        Date.parse(String(bk.getString('end_at') || '').replace(' ', 'T')) -
        Date.parse(String(bk.getString('start_at') || '').replace(' ', 'T'))
      if (dur > 0) {
        novoEnd = new Date(Date.parse(novoStart.replace(' ', 'T')) + dur)
          .toISOString()
          .replace('T', ' ')
          .slice(0, 19)
      }
    } catch (_) {}

    // ---- Google: PATCH no evento (mantém o mesmo meet_link) ----
    var googleEventId = ''
    try {
      googleEventId = String(bk.getString('google_event_id') || '').trim()
    } catch (_) {}
    function toRfc3339(v) {
      var s = String(v || '').trim()
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s)) {
        return s.replace(' ', 'T')
      }
      return s
    }
    var patchOk = false
    var patchErro = ''
    var token = ''
    if (googleEventId) {
      try {
        var st = $app.store()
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
        var patchBody = {
          start: { dateTime: toRfc3339(novoStart) },
          end: { dateTime: toRfc3339(novoEnd) },
        }
        var patchRes = $http.send({
          url:
            'https://www.googleapis.com/calendar/v3/calendars/' +
            encodeURIComponent(calendarId) +
            '/events/' +
            encodeURIComponent(googleEventId) +
            '?sendUpdates=all',
          method: 'PATCH',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(patchBody),
          timeout: 20,
        })
        if (patchRes.statusCode >= 200 && patchRes.statusCode < 300) {
          patchOk = true
        } else if (patchRes.statusCode === 404 || patchRes.statusCode === 410) {
          patchErro = 'evento não encontrado na agenda (404/410)'
        } else {
          patchErro = 'calendar patch HTTP ' + patchRes.statusCode
        }
        if (!patchOk) {
          console.error('[mentoria-reagendar] PATCH falhou booking=' + bk.id + ': ' + patchErro)
        }
      } catch (gErr) {
        patchErro = String(gErr && gErr.message ? gErr.message : gErr)
        console.error('[mentoria-reagendar] erro Google (booking=' + bk.id + '): ' + patchErro)
      }
    } else {
      // Sem evento na agenda, ainda é possível trocar os horários no banco.
      console.log('[mentoria-reagendar] booking=' + bk.id + ' sem evento Google — só horários')
    }

    // Se o PATCH no Google falhou, NÃO mexe no banco (mantém horário atual).
    if (googleEventId && !patchOk) {
      var logsF = []
      var rawF = String(bk.getString('log_integracao') || '').trim()
      if (rawF !== '' && rawF !== '[]' && rawF !== 'null') {
        try {
          var parsedF = JSON.parse(rawF)
          if (parsedF && typeof parsedF === 'object' && parsedF.length) logsF = parsedF
        } catch (_) {}
      }
      logsF.push({
        when: new Date().toISOString(),
        acao: 'reagendar',
        ok: false,
        evento: googleEventId,
        erro: patchErro,
      })
      while (logsF.length > 30) logsF.shift()
      try {
        bk.set('log_integracao', logsF)
      } catch (saErr) {
        bk.set('log_integracao', JSON.stringify(logsF))
      }
      try {
        $app.save(bk)
      } catch (_) {}
      return e.json(502, {
        error:
          'Não foi possível reagendar na agenda agora (' +
          patchErro +
          '). Sua reserva continua no horário original — tente novamente em instantes.',
      })
    }

    // ---- Slots: libera o antigo e ocupa o novo ----
    var slotLiberado = false
    var slotOcupado = false
    try {
      var slotAntigo = $app.findRecordById('mentorship_slots', oldSlotId)
      if (String(slotAntigo.getString('booking') || '') === bk.id) {
        slotAntigo.set('status', 'livre')
        slotAntigo.set('booking', '')
        $app.save(slotAntigo)
        slotLiberado = true
      }
    } catch (slErr) {
      console.error('[mentoria-reagendar] slot antigo ' + oldSlotId + ': ' + slErr.message)
    }
    try {
      slotNovo.set('status', 'reservado')
      slotNovo.set('booking', bk.id)
      $app.save(slotNovo)
      slotOcupado = true
    } catch (slErr2) {
      console.error('[mentoria-reagendar] slot novo ' + novoSlotId + ': ' + slErr2.message)
      // rollback: tenta reocupar o antigo
      try {
        var slotBack = $app.findRecordById('mentorship_slots', oldSlotId)
        if (String(slotBack.getString('booking') || '') === '') {
          slotBack.set('status', 'reservado')
          slotBack.set('booking', bk.id)
          $app.save(slotBack)
        }
      } catch (_) {}
      return e.json(502, {
        error: 'O horário novo não pôde ser reservado. Tente outro horário.',
      })
    }

    // ---- Atualiza a reserva ----
    try {
      bk.set('slot', novoSlotId)
      bk.set('start_at', novoStart)
      bk.set('end_at', novoEnd)
      // flags de lembrete/retry: o novo horário merece novos lembretes.
      try {
        bk.set('lembrete_24h_enviado', false)
      } catch (_) {}
      try {
        bk.set('lembrete_1h_enviado', false)
      } catch (_) {}
      try {
        bk.set('email_confirmacao_enviado', false)
      } catch (_) {}
      var logs2 = []
      var raw2 = String(bk.getString('log_integracao') || '').trim()
      if (raw2 !== '' && raw2 !== '[]' && raw2 !== 'null') {
        try {
          var parsed2 = JSON.parse(raw2)
          if (parsed2 && typeof parsed2 === 'object' && parsed2.length) logs2 = parsed2
        } catch (_) {}
      }
      logs2.push({
        when: new Date().toISOString(),
        acao: 'reagendar',
        ok: true,
        evento: googleEventId,
        de: String(bk.originalCopy ? bk.originalCopy().get('start_at') : ''),
        para: novoStart,
        slot_antigo: oldSlotId,
        slot_novo: novoSlotId,
        evento_patched: patchOk,
      })
      while (logs2.length > 30) logs2.shift()
      try {
        bk.set('log_integracao', logs2)
      } catch (saErr2) {
        bk.set('log_integracao', JSON.stringify(logs2))
      }
      $app.save(bk)
    } catch (svErr) {
      console.error('[mentoria-reagendar] falha ao salvar booking=' + bk.id + ': ' + svErr.message)
      return e.json(500, { error: 'Não foi salvar o reagendamento. Tente novamente.' })
    }

    console.log(
      '[mentoria-reagendar] booking=' +
        bk.id +
        ' reagendado por ' +
        (isAdmin ? 'admin' : 'aluno') +
        ' para ' +
        novoStart +
        ' | slot antigo=' +
        (slotLiberado ? 'liberado' : 'não mexido') +
        ' | slot novo=' +
        (slotOcupado ? 'ocupado' : 'FALHOU'),
    )
    return e.json(200, {
      ok: true,
      evento_patched: patchOk,
      slot_liberado: slotLiberado,
      slot_novo: novoSlotId,
      start_at: novoStart,
    })
  },
  $apis.requireAuth(),
)
