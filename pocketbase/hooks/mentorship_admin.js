// ---------------------------------------------------------------------------
// Mentoria Meet — rota ADMIN (rodada 2b).
// Regra JSVM: nada de top-level compartilhado — tudo inline no callback.
//
// GET /backend/v1/admin/mentorias/sessoes?status=&mentor=&de=&ate=
//      → lista de sessões (bookings) com nome do mentorado/mentor, status,
//        link_status e log_integracao (sanitizado — sem tokens/segredos).
// POST /backend/v1/admin/mentorias/gerar-link
//      { booking_id } → (re)cria o evento Google Calendar/Meet da sessão.
//      Idempotente: se já existe google_event_id, apenas devolve o link
//      existente sem recriar o evento. Se a criação falha, grava
//      link_status='erro_link' + log_integracao para diagnóstico.
//
// Log sanitizado: qualquer campo cujo nome contenha token/secret/key/auth/
// senha/authorization/bearer/credential é removido antes de responder.
// ---------------------------------------------------------------------------

routerAdd(
  'GET',
  '/backend/v1/admin/mentorias/sessoes',
  function (e) {
    const info = e.requestInfo()
    if (!info || !info.auth || info.auth.get('role') !== 'admin') {
      return e.json(403, { ok: false, message: 'Acesso restrito ao admin.' })
    }

    try {
      const q = info.query || {}
      const fStatus = (q.status + '').trim()
      const fMentor = (q.mentor + '').trim()
      const fDe = (q.de + '').trim() // AAAA-MM-DD
      const fAte = (q.ate + '').trim() // AAAA-MM-DD

      const parts = []
      const params = {}
      if (fStatus) {
        parts.push('status = {:status}')
        params.status = fStatus
      }
      if (fMentor) {
        // Filtro por mentor: aceita o id do registro em mentors OU parte do
        // nome (busca o nome em mentors/mentorships e filtra pelos ids).
        let mentorIds = []
        try {
          const porId = $app.findRecordById('mentors', fMentor)
          if (porId) mentorIds.push(fMentor)
        } catch (nId) {}
        if (mentorIds.length === 0) {
          const porNome = $app.findRecordsByFilter('mentors', 'name ~ {:nome}', '', 50, 0, {
            nome: fMentor,
          })
          for (let m = 0; m < porNome.length; m++) {
            mentorIds.push(porNome[m].get('id') + '')
          }
        }
        if (mentorIds.length === 0) {
          return e.json(200, { ok: true, sessoes: [] })
        }
        const orM = []
        for (let m = 0; m < mentorIds.length; m++) {
          params['mid' + m] = mentorIds[m]
          orM.push('mentor = {:mid' + m + '}')
        }
        parts.push('(' + orM.join(' || ') + ')')
      }
      if (fDe) {
        parts.push('start_at >= {:de}')
        params.de = fDe + ' 00:00:00.000Z'
      }
      if (fAte) {
        parts.push('start_at <= {:ate}')
        params.ate = fAte + ' 23:59:59.999Z'
      }

      const bookings = $app.findRecordsByFilter(
        'mentorship_bookings',
        parts.length ? parts.join(' && ') : '',
        '-start_at',
        500,
        0,
        params,
      )

      const sessoes = []
      for (let i = 0; i < bookings.length; i++) {
        const b = bookings[i]

        let alunoNome = ''
        const alunoId = b.get('user') + ''
        if (alunoId) {
          try {
            const u = $app.findRecordById('users', alunoId)
            alunoNome = (u.get('name') + '').trim()
            if (!alunoNome) alunoNome = (u.get('email') + '').split('@')[0]
          } catch (errU) {
            alunoNome = ''
          }
        }

        let mentorNome = ''
        const mentorId = b.get('mentor') + ''
        if (mentorId) {
          // booking.mentor é relação com a coleção mentors (não users).
          try {
            mentorNome = ($app.findRecordById('mentors', mentorId).get('name') + '').trim()
          } catch (errM1) {
            mentorNome = ''
          }
        }
        if (!mentorNome) {
          // reserva sem mentor direto: cai para o mentor da mentoria
          try {
            const m = $app.findRecordById('mentorships', b.get('mentorship') + '')
            const mid = m.get('mentor') + ''
            if (mid) {
              mentorNome = ($app.findRecordById('mentors', mid).get('name') + '').trim()
            }
          } catch (errM2) {
            mentorNome = ''
          }
        }

        let titulo = ''
        try {
          titulo = $app.findRecordById('mentorships', b.get('mentorship') + '').get('title') + ''
        } catch (errT) {
          titulo = ''
        }

        // log_integracao (JSON string) — sanitiza chaves sensíveis.
        let logBruto = b.get('log_integracao') + ''
        let logLimpo = null
        if (logBruto) {
          try {
            const parsed = JSON.parse(logBruto)
            const sanitize = function (obj) {
              if (!obj || typeof obj !== 'object') return obj
              const out = Array.isArray(obj) ? [] : {}
              const keys = Object.keys(obj)
              for (let k = 0; k < keys.length; k++) {
                const key = keys[k]
                const kl = key.toLowerCase()
                if (
                  kl.indexOf('token') !== -1 ||
                  kl.indexOf('secret') !== -1 ||
                  kl.indexOf('key') !== -1 ||
                  kl.indexOf('password') !== -1 ||
                  kl.indexOf('senha') !== -1 ||
                  kl.indexOf('authorization') !== -1 ||
                  kl.indexOf('bearer') !== -1 ||
                  kl.indexOf('credential') !== -1 ||
                  kl === 'access_token' ||
                  kl === 'refresh_token'
                ) {
                  out[key] = '[oculto]'
                } else if (typeof obj[key] === 'object' && obj[key] !== null) {
                  out[key] = sanitize(obj[key])
                } else {
                  out[key] = obj[key]
                }
              }
              return out
            }
            logLimpo = sanitize(parsed)
          } catch (errParse) {
            logLimpo = { bruto: logBruto.slice(0, 2000) }
          }
        }

        sessoes.push({
          id: b.get('id') + '',
          mentorship_id: b.get('mentorship') + '',
          title: titulo,
          aluno_nome: alunoNome,
          mentor_nome: mentorNome,
          start_at: b.get('start_at') + '',
          end_at: b.get('end_at') + '',
          status: b.get('status') + '',
          meet_link: b.get('meet_link') + '',
          google_event_id: b.get('google_event_id') + '',
          link_status: b.get('link_status') + '',
          log_integracao: logLimpo,
          created: b.get('created') + '',
          updated: b.get('updated') + '',
        })
      }

      return e.json(200, { ok: true, sessoes: sessoes })
    } catch (err) {
      console.error('[admin/mentorias/sessoes] erro: ' + (err && err.message ? err.message : err))
      return e.json(500, { ok: false, message: 'Erro ao carregar as sessões.' })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/admin/mentorias/gerar-link',
  function (e) {
    const info = e.requestInfo()
    if (!info || !info.auth || info.auth.get('role') !== 'admin') {
      return e.json(403, { ok: false, message: 'Acesso restrito ao admin.' })
    }
    const body = info.body || {}
    const bookingId = (body.booking_id + '').trim()
    if (!bookingId) return e.json(400, { ok: false, message: 'booking_id é obrigatório.' })

    try {
      const b = $app.findRecordById('mentorship_bookings', bookingId)

      // Idempotência: já existe evento Google → não recria, só devolve.
      const gEventId = (b.get('google_event_id') + '').trim()
      const meetLink = (b.get('meet_link') + '').trim()
      if (gEventId && meetLink) {
        return e.json(200, {
          ok: true,
          ja_existia: true,
          meet_link: meetLink,
          google_event_id: gEventId,
          link_status: b.get('link_status') + '',
        })
      }

      // --- Dados do evento (mesmo formato do BLOCO 5 do ipag_webhook.js) ---
      const startAt = b.get('start_at') + ''
      const endAt = b.get('end_at') + ''
      if (!startAt || !endAt) {
        return e.json(400, { ok: false, message: 'Reserva sem data de início/fim.' })
      }

      let titulo = 'Mentoria'
      let mentorEmail = ''
      let alunoEmail = ''
      try {
        const m = $app.findRecordById('mentorships', b.get('mentorship') + '')
        titulo = m.get('title') + ''
        const mid = m.get('mentor') + ''
        if (mid) {
          try {
            const mr = $app.findRecordById('mentors', mid)
            mentorEmail = (mr.get('email') + '').trim()
          } catch (errMr) {
            mentorEmail = ''
          }
        }
      } catch (errM) {
        titulo = 'Mentoria'
      }
      const alunoId = b.get('user') + ''
      if (alunoId) {
        try {
          alunoEmail = ($app.findRecordById('users', alunoId).get('email') + '').trim()
        } catch (errU) {
          alunoEmail = ''
        }
      }

      // --- Credenciais Google (mesmas env vars do webhook) ---
      const CLIENT_ID = (
        $secrets.get('GOOGLE_CLIENT_ID') ||
        $os.getenv('GOOGLE_CLIENT_ID') ||
        ''
      ).trim()
      const CLIENT_SECRET = (
        $secrets.get('GOOGLE_CLIENT_SECRET') ||
        $os.getenv('GOOGLE_CLIENT_SECRET') ||
        ''
      ).trim()
      const REFRESH_TOKEN = (
        $secrets.get('GOOGLE_REFRESH_TOKEN') ||
        $os.getenv('GOOGLE_REFRESH_TOKEN') ||
        ''
      ).trim()
      if (!CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN) {
        return e.json(500, {
          ok: false,
          message:
            'Credenciais Google ausentes no servidor (GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN).',
        })
      }

      // --- Refresh token → access token ---
      let accessToken = ''
      let tokenErr = ''
      try {
        const tokenRes = $http.send({
          url: 'https://oauth2.googleapis.com/token',
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body:
            'client_id=' +
            encodeURIComponent(CLIENT_ID) +
            '&client_secret=' +
            encodeURIComponent(CLIENT_SECRET) +
            '&refresh_token=' +
            encodeURIComponent(REFRESH_TOKEN) +
            '&grant_type=refresh_token',
        })
        if (
          tokenRes.statusCode >= 200 &&
          tokenRes.statusCode < 300 &&
          tokenRes.json &&
          tokenRes.json.access_token
        ) {
          accessToken = tokenRes.json.access_token
        } else {
          tokenErr = 'HTTP ' + tokenRes.statusCode
        }
      } catch (errTok) {
        tokenErr = errTok && errTok.message ? errTok.message : '' + errTok
      }
      if (!accessToken) {
        return e.json(502, { ok: false, message: 'Falha ao renovar token Google: ' + tokenErr })
      }

      // --- Criação do evento com ConferenceData (Meet) ---
      const attendees = []
      if (mentorEmail) attendees.push({ email: mentorEmail })
      if (alunoEmail) attendees.push({ email: alunoEmail })
      const eventBody = {
        summary: 'Mentoria: ' + titulo,
        start: { dateTime: startAt, timeZone: 'America/Sao_Paulo' },
        end: { dateTime: endAt, timeZone: 'America/Sao_Paulo' },
        attendees: attendees,
        conferenceData: {
          createRequest: {
            requestId: 'mentoria_' + bookingId + '_' + Date.now(),
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      }

      let evRes
      try {
        evRes = $http.send({
          url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(eventBody),
        })
      } catch (errEv) {
        return e.json(502, {
          ok: false,
          message:
            'Falha na chamada Google Calendar: ' +
            (errEv && errEv.message ? errEv.message : '' + errEv),
        })
      }

      if (evRes.statusCode < 200 || evRes.statusCode >= 300) {
        const logEntry = {
          quando: new Date().toISOString(),
          acao: 'gerar_link_admin',
          resultado: 'erro',
          http_status: evRes.statusCode,
          resposta: (evRes.raw + '').slice(0, 1500),
        }
        try {
          const logsAnteriores = b.get('log_integracao') + ''
          let arr = []
          if (logsAnteriores) {
            try {
              const p = JSON.parse(logsAnteriores)
              if (Array.isArray(p)) arr = p
            } catch (ig) {}
          }
          arr.push(logEntry)
          b.set('log_integracao', JSON.stringify(arr))
          b.set('link_status', 'erro_link')
          $app.save(b)
        } catch (ig2) {}

        return e.json(502, {
          ok: false,
          message: 'Google Calendar recusou a criação do evento (HTTP ' + evRes.statusCode + ').',
        })
      }

      const evId = evRes.json && evRes.json.id ? evRes.json.id + '' : ''
      const hangout = evRes.json && evRes.json.hangoutLink ? evRes.json.hangoutLink + '' : ''

      const logEntryOk = {
        quando: new Date().toISOString(),
        acao: 'gerar_link_admin',
        resultado: 'ok',
        google_event_id: evId,
        http_status: evRes.statusCode,
      }
      try {
        const logsAnteriores = b.get('log_integracao') + ''
        let arr = []
        if (logsAnteriores) {
          try {
            const p = JSON.parse(logsAnteriores)
            if (Array.isArray(p)) arr = p
          } catch (ig) {}
        }
        arr.push(logEntryOk)
        b.set('log_integracao', JSON.stringify(arr))
      } catch (ig2) {}

      b.set('google_event_id', evId)
      if (hangout) b.set('meet_link', hangout)
      b.set('link_status', 'ok')
      $app.save(b)

      return e.json(200, {
        ok: true,
        ja_existia: false,
        meet_link: hangout,
        google_event_id: evId,
        link_status: 'ok',
      })
    } catch (err) {
      console.error(
        '[admin/mentorias/gerar-link] erro: ' + (err && err.message ? err.message : err),
      )
      return e.json(500, { ok: false, message: 'Erro ao gerar o link da sessão.' })
    }
  },
  $apis.requireAuth(),
)
