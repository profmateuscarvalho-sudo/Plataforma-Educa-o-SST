// ---------------------------------------------------------------------------
// [TEMPORÁRIO — EXCLUÍDO ANTES DO COMMIT] Teste obrigatório [TESTE] da tarefa:
// cria uma reserva de mentoria de teste (mentor E mentorado = mateus@…, sem
// pagamento real), chama criarEventoMeet UMA VEZ com sendUpdates='none',
// confirma o hangoutLink, depois DELETA o evento (sendUpdates='none') e marca
// a reserva como cancelada.
//   GET  /backend/v1/mentorias/meet-teste            → cria evento + reserva
//   GET  /backend/v1/mentorias/meet-teste?etapa=cleanup&booking_id=…&event_id=…
//       → deleta o evento + marca a reserva cancelada
// Rota com bypass de debug (sem requireAuth) — usada apenas nesta rodada.
// ---------------------------------------------------------------------------

routerAdd('GET', '/backend/v1/mentorias/meet-teste', function (e) {
  try {
    var body = e.requestInfo().body || {}
    var params = e.requestInfo().query || {}
    var etapa = String(body.etapa || params.etapa || 'criar')

    // ------- etapa cleanup: deleta o evento e cancela a reserva -------
    if (etapa === 'cleanup') {
      var bookingId = String(body.booking_id || params.booking_id || '').trim()
      var eventId = String(body.event_id || params.event_id || '').trim()
      if (!bookingId) {
        return e.json(400, { error: 'booking_id obrigatório' })
      }
      var rec = $app.findRecordById('mentorship_bookings', bookingId)
      var evId = eventId || String(rec.getString('google_event_id') || '').trim()
      var delOk = false
      if (evId) {
        var calendarId = String(
          $secrets.get('GOOGLE_CALENDAR_ID') || $os.getenv('GOOGLE_CALENDAR_ID') || 'primary',
        ).trim()
        var token = meetObterTokenGoogle()
        var respDel = $http.send({
          url:
            'https://www.googleapis.com/calendar/v3/calendars/' +
            encodeURIComponent(calendarId) +
            '/events/' +
            encodeURIComponent(evId) +
            '?sendUpdates=none',
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + token },
          timeout: 15,
        })
        delOk = respDel.statusCode >= 200 && respDel.statusCode < 300
        if (!delOk && respDel.statusCode !== 410 && respDel.statusCode !== 404) {
          return e.json(respDel.statusCode, {
            error: 'falha ao deletar evento (HTTP ' + respDel.statusCode + ')',
          })
        }
      }
      rec.set('status', 'cancelado')
      rec.set('link_status', '')
      rec.set('meet_link', '')
      rec.set('google_event_id', '')
      rec.set('event_html_link', '')
      $app.save(rec)
      return e.json(200, { evento_deletado: delOk, reserva: 'cancelada' })
    }

    // ------- etapa criar: reserva [TESTE] + evento Meet (sendUpdates=none) -------
    var mentorUser = null
    var mentoria = null
    var slot = null
    var mentoriaIdStr = ''
    var mentorIdStr = ''
    try {
      mentorUser = $app.findFirstRecordByFilter('users', "email = 'mateus@educacaosst.com.br'")
      mentorIdStr = String(mentorUser.id)
    } catch (usrErr) {
      return e.json(404, { error: 'usuário de teste não encontrado: ' + usrErr.message })
    }
    try {
      var msList = $app.findRecordsByFilter('mentorships', 'id != ""', '-created', 1, 0)
      if (!msList.length) {
        return e.json(404, { error: 'nenhuma mentoria cadastrada' })
      }
      mentoria = msList[0]
      mentoriaIdStr = String(mentoria.id)
    } catch (msErr) {
      return e.json(404, { error: 'mentoria de teste não encontrada: ' + msErr.message })
    }
    var futuros = []
    try {
      futuros = $app.findRecordsByFilter(
        'mentorship_slots',
        "mentorship = '" +
          mentoriaIdStr +
          "' && status = 'livre' && start_at > '" +
          new Date().toISOString() +
          "'",
        'start_at',
        1,
        0,
      )
    } catch (slErr) {
      return e.json(500, { error: 'falha ao buscar slots: ' + slErr.message })
    }
    if (!futuros.length) {
      return e.json(409, { error: 'nenhum slot livre futuro para teste' })
    }
    slot = futuros[0]

    var bookingsCol = $app.findCollectionByNameOrId('mentorship_bookings')
    var booking = new Record(bookingsCol)
    booking.set('mentorship', String(mentoria.id))
    booking.set('mentor', String(mentorUser.id))
    booking.set('user', String(mentorUser.id))
    booking.set('slot', String(slot.id))
    booking.set('start_at', String(slot.get('start_at') || ''))
    booking.set('end_at', String(slot.get('end_at') || ''))
    booking.set('status', 'confirmado')
    booking.set('notes', 'Reserva [TESTE] — teste da integração Meet (sem pagamento real).')
    $app.save(booking)
    slot.set('status', 'reservado')
    slot.set('booking', String(booking.id))
    $app.save(slot)

    var mentorNome = String(mentorUser.getString('name') || '')
    var mentorEmail = ''
    try {
      mentorEmail = String(mentorUser.getString('email') || '').trim()
    } catch (_) {
      mentorEmail = String(mentorUser.email() || '').trim()
    }

    var resultado = meetCriarEvento({
      bookingId: String(booking.id),
      mentoradoNome: mentorNome,
      mentoradoEmail: mentorEmail,
      mentorNome: mentorNome,
      mentorEmail: mentorEmail,
      startIso: String(slot.get('start_at') || ''),
      endIso: String(slot.get('end_at') || ''),
      sendUpdates: 'none',
    })

    if (resultado && resultado.ok) {
      booking.set('meet_link', String(resultado.meetLink || ''))
      booking.set('google_event_id', String(resultado.eventId || ''))
      booking.set('event_html_link', String(resultado.htmlLink || ''))
      booking.set('link_status', 'ok')
      booking.set('meet_tentativas', 1)
      $app.save(booking)
      return e.json(200, {
        booking_id: String(booking.id),
        event_id: String(resultado.eventId || ''),
        meet_link: String(resultado.meetLink || ''),
        html_link: String(resultado.htmlLink || ''),
        tem_hangout_link: String(resultado.meetLink || '') !== '',
      })
    }
    var erroMsg = String((resultado && resultado.erro) || 'erro desconhecido')
    booking.set('link_status', 'erro_link')
    $app.save(booking)
    meetLogAppend(booking, {
      ts: new Date().toISOString(),
      origem: 'meet_teste',
      acao: 'criar_meet',
      resultado: 'erro',
      erro: erroMsg,
    })
    $app.save(booking)
    return e.json(500, { error: erroMsg, booking_id: String(booking.id) })
  } catch (err) {
    console.error('[meet-teste] falha: ' + String(err && err.message ? err.message : err))
    return e.json(500, { error: String(err && err.message ? err.message : err) })
  }
})
