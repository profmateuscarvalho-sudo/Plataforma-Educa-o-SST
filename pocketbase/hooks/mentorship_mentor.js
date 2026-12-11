// ---------------------------------------------------------------------------
// Mentoria Meet — rotas do MENTOR (rodada 2b).
// Regra JSVM: nada de top-level compartilhado — tudo que um callback usa fica
// DENTRO do callback (mesmo padrão de mentorship_cancelar.js / _reagendar.js).
//
// GET  /backend/v1/mentorias/minhas-sessoes   (mentor ou admin)
//      → reservas confirmadas/reservado/concluido/nao_compareceu do mentor
//        logado, com nome do mentorado. Nunca expõe anotações do mentorado.
// POST /backend/v1/mentorias/anotacao         (mentor da sessão ou admin)
//      { booking_id, anotacao } → salva mentor_notes na reserva (idempotente).
// POST /backend/v1/mentorias/status-sessao    (mentor da sessão ou admin)
//      { booking_id, resultado: 'realizada' | 'nao_compareceu' }
//      → grava status (concluido/nao_compareceu). Idempotente.
//
// Permissão: mentor autenticado só age sobre reservas cujo mentor === ele;
// admin (role=admin) age sobre qualquer reserva. mentor_notes é devolvido
// apenas nessas rotas — a rota do mentorado e a listagem da coleção nunca
// expõem o campo a terceiros.
// ---------------------------------------------------------------------------

routerAdd(
  'GET',
  '/backend/v1/mentorias/minhas-sessoes',
  function (e) {
    const info = $apis.requestInfo(e)
    const admin = info && info.auth && info.auth.get('role') === 'admin'

    let mentorId = ''
    if (info && info.auth && !admin) {
      mentorId = info.auth.get('id') + ''
    }

    try {
      // Mentores são identificados pelo e-mail do usuário (mentors.email).
      let mentorRecordIds = []
      if (!admin) {
        const emailMentor = (info.auth.get('email') + '').trim().toLowerCase()
        if (!emailMentor) {
          return e.json(200, { ok: true, sessoes: [] })
        }
        const mentores = $app.findRecordsByFilter('mentors', 'email ~ {:email}', '', 200, 0, {
          email: emailMentor,
        })
        for (let i = 0; i < mentores.length; i++) mentorRecordIds.push(mentores[i].get('id') + '')
        if (mentorRecordIds.length === 0) {
          return e.json(200, { ok: true, sessoes: [] })
        }
      }

      // Filtra por mentor: com o id do usuário (booking.mentor = users.id)
      // OU pelo id do registro em mentors (mentoria vinda do antigo fluxo).
      let filtros = []
      let params = {}
      if (admin) {
        filtros.push("status != 'cancelado'")
      } else {
        filtros.push("status != 'cancelado'")
        const or = []
        params = { uid: mentorId }
        or.push('mentor = {:uid}')
        for (let i = 0; i < mentorRecordIds.length; i++) {
          params['mid' + i] = mentorRecordIds[i]
          or.push('mentoria_mentor = {:mid' + i + '}')
        }
        filtros.push('(' + or.join(' || ') + ')')
      }

      const bookings = $app.findRecordsByFilter(
        'mentorship_bookings',
        filtros.join(' && '),
        'start_at',
        500,
        0,
        params,
      )

      const sessoes = []
      for (let i = 0; i < bookings.length; i++) {
        const b = bookings[i]
        const mentorshipId = b.get('mentorship') + ''
        let titulo = ''
        let mentorNome = ''
        try {
          const m = $app.findRecordById('mentorships', mentorshipId)
          titulo = m.get('title') + ''
          const mid = m.get('mentor') + ''
          if (mid) {
            try {
              mentorNome = $app.findRecordById('mentors', mid).get('name') + ''
            } catch (err2) {
              mentorNome = ''
            }
          }
        } catch (err3) {
          titulo = ''
        }

        // Nome do mentorado: users.name, com fallback para o e-mail.
        let alunoNome = ''
        const alunoId = b.get('user') + ''
        if (alunoId) {
          try {
            const u = $app.findRecordById('users', alunoId)
            alunoNome = (u.get('name') + '').trim()
            if (!alunoNome) alunoNome = (u.get('email') + '').split('@')[0]
          } catch (err4) {
            alunoNome = ''
          }
        }

        const anotacao = b.get('mentor_notes') + ''
        const bruto = b.get('link_status') + ''
        const linkStatus = ['ok', 'erro_link', 'criando', 'sem_link'].includes(bruto)
          ? bruto
          : 'sem_link'

        sessoes.push({
          id: b.get('id') + '',
          mentorship_id: mentorshipId,
          title: titulo,
          mentor_name: mentorNome,
          aluno_nome: alunoNome,
          start_at: b.get('start_at') + '',
          end_at: b.get('end_at') + '',
          status: b.get('status') + '',
          meet_link: b.get('meet_link') + '',
          google_event_id: b.get('google_event_id') + '',
          link_status: linkStatus,
          anotacao: anotacao,
          updated: b.get('updated') + '',
        })
      }

      return e.json(200, { ok: true, sessoes: sessoes })
    } catch (err) {
      console.error('[mentorias/minhas-sessoes] erro: ' + (err && err.message ? err.message : err))
      return e.json(500, { ok: false, message: 'Erro ao carregar suas sessões.' })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/mentorias/anotacao',
  function (e) {
    const info = $apis.requestInfo(e)
    if (!info || !info.auth) return e.json(401, { ok: false, message: 'Não autenticado.' })
    const admin = info.auth.get('role') === 'admin'
    const body = info.body || {}
    const bookingId = (body.booking_id + '').trim()
    const anotacao =
      body.anotacao === undefined || body.anotacao === null
        ? ''
        : (body.anotacao + '').slice(0, 5000)
    if (!bookingId) return e.json(400, { ok: false, message: 'booking_id é obrigatório.' })

    try {
      const b = $app.findRecordById('mentorship_bookings', bookingId)
      if (!admin && b.get('mentor') + '' !== info.auth.get('id') + '') {
        // mentor pode ser referenciado por mentoria (antigo fluxo) — checa via mentors.email
        let ehOMentor = false
        const emailMentor = (info.auth.get('email') + '').trim().toLowerCase()
        if (emailMentor) {
          const mentorshipId = b.get('mentorship') + ''
          try {
            const m = $app.findRecordById('mentorships', mentorshipId)
            const mid = m.get('mentor') + ''
            if (mid) {
              const mr = $app.findRecordById('mentors', mid)
              ehOMentor = (mr.get('email') + '').trim().toLowerCase() === emailMentor
            }
          } catch (err0) {
            ehOMentor = false
          }
        }
        if (!ehOMentor) {
          return e.json(403, { ok: false, message: 'Você não é o mentor desta sessão.' })
        }
      }
      b.set('mentor_notes', anotacao)
      $app.save(b)
      return e.json(200, { ok: true })
    } catch (err) {
      console.error('[mentorias/anotacao] erro: ' + (err && err.message ? err.message : err))
      return e.json(500, { ok: false, message: 'Erro ao salvar a anotação.' })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/mentorias/status-sessao',
  function (e) {
    const info = $apis.requestInfo(e)
    if (!info || !info.auth) return e.json(401, { ok: false, message: 'Não autenticado.' })
    const admin = info.auth.get('role') === 'admin'
    const body = info.body || {}
    const bookingId = (body.booking_id + '').trim()
    const resultado = (body.resultado + '').trim()
    if (!bookingId) return e.json(400, { ok: false, message: 'booking_id é obrigatório.' })
    if (resultado !== 'realizada' && resultado !== 'nao_compareceu') {
      return e.json(400, { ok: false, message: 'resultado inválido.' })
    }

    try {
      const b = $app.findRecordById('mentorship_bookings', bookingId)
      if (!admin && b.get('mentor') + '' !== info.auth.get('id') + '') {
        let ehOMentor = false
        const emailMentor = (info.auth.get('email') + '').trim().toLowerCase()
        if (emailMentor) {
          const mentorshipId = b.get('mentorship') + ''
          try {
            const m = $app.findRecordById('mentorships', mentorshipId)
            const mid = m.get('mentor') + ''
            if (mid) {
              const mr = $app.findRecordById('mentors', mid)
              ehOMentor = (mr.get('email') + '').trim().toLowerCase() === emailMentor
            }
          } catch (err0) {
            ehOMentor = false
          }
        }
        if (!ehOMentor) {
          return e.json(403, { ok: false, message: 'Você não é o mentor desta sessão.' })
        }
      }

      const statusAtual = b.get('status') + ''
      if (statusAtual === 'cancelado') {
        return e.json(400, { ok: false, message: 'Sessão cancelada não pode ser marcada.' })
      }
      // Idempotente: se já está no estado pedido, não regrava.
      const novoStatus = resultado === 'realizada' ? 'concluido' : 'nao_compareceu'
      if (statusAtual === novoStatus) {
        return e.json(200, { ok: true, status: novoStatus })
      }
      if (statusAtual === 'reservado') {
        return e.json(400, {
          ok: false,
          message: 'A reserva ainda não foi confirmada (aguardando pagamento).',
        })
      }
      b.set('status', novoStatus)
      $app.save(b)
      return e.json(200, { ok: true, status: novoStatus })
    } catch (err) {
      console.error('[mentorias/status-sessao] erro: ' + (err && err.message ? err.message : err))
      return e.json(500, { ok: false, message: 'Erro ao atualizar o status da sessão.' })
    }
  },
  $apis.requireAuth(),
)
