// ---------------------------------------------------------------------------
// MENTORIAS — GERAÇÃO DE SLOTS POR RECORRÊNCIA SEMANAL (tela única 'Mentores')
// POST /backend/v1/admin/mentorias/gerar-recorrencia  (somente admin)
//
// Body: { mentorship_id, dias: [0..6], horarios: ['19:00','20:00'],
//         de: 'AAAA-MM-DD', ate: 'AAAA-MM-DD' }
//
// Gera mentorship_slots para cada data no período cujo dia da semana esteja
// em 'dias', um slot por horário de 'horarios' (fuso de Brasília, UTC-3 fixo).
// DEDUPE: ignora (sem criar) quando já existe slot do MESMO mentorship com o
// MESMO start_at — e NUNCA toca em slots não-livres (reservado/vendido/
// bloqueado continuam intactos). Nada é apagado.
//
// CONVENÇÃO JSVM: toda a lógica fica INLINE dentro do callback — declarações
// top-level causam "Hook scoping error"; sem imports ($os etc.).
// ---------------------------------------------------------------------------

routerAdd(
  'POST',
  '/backend/v1/admin/mentorias/gerar-recorrencia',
  function (e) {
    const info = e.requestInfo()
    if (!info || !info.auth || info.auth.get('role') !== 'admin') {
      return e.json(403, { ok: false, message: 'Acesso restrito ao admin.' })
    }

    try {
      const body = info.body || {}
      const mentorshipId = (body.mentorship_id + '').trim()
      if (!mentorshipId) {
        return e.json(400, { ok: false, message: 'mentorship_id é obrigatório.' })
      }

      let mentoria = null
      try {
        mentoria = $app.findRecordById('mentorships', mentorshipId)
      } catch (errM) {
        return e.json(404, { ok: false, message: 'Mentoria não encontrada.' })
      }

      // Duração da sessão (default 60 min, mínimo 15)
      let duracaoMin = 60
      try {
        const sm = Number(mentoria.get('session_minutes') || 0)
        if (sm >= 15) duracaoMin = Math.floor(sm)
      } catch (errS) {}

      const mentorId = (mentoria.get('mentor') + '').trim()

      // dias da semana (0=domingo..6=sábado) e horários HH:MM
      const dias = []
      if (Array.isArray(body.dias)) {
        for (let i = 0; i < body.dias.length; i++) {
          const d = Number(body.dias[i])
          if (d >= 0 && d <= 6 && dias.indexOf(d) === -1) dias.push(d)
        }
      }
      const horarios = []
      if (Array.isArray(body.horarios)) {
        for (let h = 0; h < body.horarios.length; h++) {
          const t = (body.horarios[h] + '').trim()
          if (/^\d{2}:\d{2}$/.test(t)) horarios.push(t)
        }
      }
      const de = (body.de + '').trim()
      const ate = (body.ate + '').trim()
      if (dias.length === 0 || horarios.length === 0) {
        return e.json(400, { ok: false, message: 'Selecione ao menos um dia e um horário.' })
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate) || ate < de) {
        return e.json(400, { ok: false, message: 'Período inválido (use AAAA-MM-DD, de <= até).' })
      }

      // Janela do período em UTC real (relógio SP tratado como UTC, -3h)
      const pDe = de.split('-')
      const pAte = ate.split('-')
      const inicioMs =
        Date.UTC(Number(pDe[0]), Number(pDe[1]) - 1, Number(pDe[2]), 0, 0, 0) - 3 * 3600 * 1000
      const fimMs =
        Date.UTC(Number(pAte[0]), Number(pAte[1]) - 1, Number(pAte[2]), 23, 59, 59) -
        3 * 3600 * 1000

      // Slots existentes da mentoria na janela (dedupe por mentorship+start_at)
      const existentes = $app.findRecordsByFilter(
        'mentorship_slots',
        "mentorship = '" +
          mentorshipId +
          "' && start_at >= '" +
          new Date(inicioMs).toISOString() +
          "' && start_at <= '" +
          new Date(fimMs).toISOString() +
          "'",
        'start_at',
        2000,
        0,
      )
      const ocupadosMs = {}
      for (let x = 0; x < existentes.length; x++) {
        const ms = Date.parse(existentes[x].get('start_at') + '')
        if (!isNaN(ms)) ocupadosMs[ms] = existentes[x].get('status') + ''
      }

      const col = $app.findCollectionByNameOrId('mentorship_slots')
      let criados = 0
      let ignorados = 0
      const criadosDetalhe = []

      // Percorre dia a dia (relógio SP) e gera os slots pedidos
      for (
        let diaMs = Date.UTC(Number(pDe[0]), Number(pDe[1]) - 1, Number(pDe[2]));
        diaMs <= Date.UTC(Number(pAte[0]), Number(pAte[1]) - 1, Number(pAte[2]));
        diaMs += 86400000
      ) {
        const dt = new Date(diaMs)
        const weekday = dt.getUTCDay()
        if (dias.indexOf(weekday) === -1) continue
        const yyyy = dt.getUTCFullYear()
        const mmS = String(dt.getUTCMonth() + 1).padStart(2, '0')
        const ddS = String(dt.getUTCDate()).padStart(2, '0')

        for (let hi = 0; hi < horarios.length; hi++) {
          const pT = horarios[hi].split(':')
          const startMs =
            Date.UTC(yyyy, Number(mmS) - 1, Number(ddS), Number(pT[0]), Number(pT[1]), 0) -
            3 * 3600 * 1000
          const statusExistente = ocupadosMs[startMs]
          if (statusExistente !== undefined) {
            // Já existe slot nesse exato instante — não duplica, não altera.
            ignorados++
            continue
          }

          const rec = new Record(col)
          rec.set('mentorship', mentorshipId)
          if (mentorId) rec.set('mentor', mentorId)
          rec.set('start_at', new Date(startMs).toISOString())
          rec.set('end_at', new Date(startMs + duracaoMin * 60000).toISOString())
          rec.set('status', 'livre')
          try {
            $app.save(rec)
            criados++
            criadosDetalhe.push(yyyy + '-' + mmS + '-' + ddS + ' ' + horarios[hi])
          } catch (errSave) {
            ignorados++
          }
        }
      }

      return e.json(200, {
        ok: true,
        criados: criados,
        ignorados: ignorados,
        detalhe: criadosDetalhe.slice(0, 200),
      })
    } catch (err) {
      console.error(
        '[admin/mentorias/gerar-recorrencia] erro: ' + (err && err.message ? err.message : err),
      )
      return e.json(500, { ok: false, message: 'Erro ao gerar os horários recorrentes.' })
    }
  },
  $apis.requireAuth(),
)

// ---------------------------------------------------------------------------
// GET /backend/v1/admin/mentorias/slots?mentorship_id=&de=&ate=
// Lista os mentorship_slots da mentoria (status livre/reservado/vendido),
// ordenados por start_at. Opcionalmente filtra por período (AAAA-MM-DD, fuso
// de Brasília/UTC-3). Somente leitura — nunca altera slots.
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/admin/mentorias/slots',
  function (e) {
    const info = e.requestInfo()
    if (!info || !info.auth || info.auth.get('role') !== 'admin') {
      return e.json(403, { ok: false, message: 'Acesso restrito ao admin.' })
    }

    try {
      const q = info.query || {}
      const mentorshipId = (q.mentorship_id + '').trim()
      if (!mentorshipId) {
        return e.json(400, { ok: false, message: 'mentorship_id é obrigatório.' })
      }

      const parts = ["mentorship = '" + mentorshipId + "'"]
      const de = (q.de + '').trim()
      const ate = (q.ate + '').trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(de)) {
        const pDe = de.split('-')
        parts.push(
          "start_at >= '" +
            new Date(
              Date.UTC(Number(pDe[0]), Number(pDe[1]) - 1, Number(pDe[2]), 0, 0, 0) -
                3 * 3600 * 1000,
            ).toISOString() +
            "'",
        )
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(ate)) {
        const pAte = ate.split('-')
        parts.push(
          "start_at <= '" +
            new Date(
              Date.UTC(Number(pAte[0]), Number(pAte[1]) - 1, Number(pAte[2]), 23, 59, 59) -
                3 * 3600 * 1000,
            ).toISOString() +
            "'",
        )
      }

      const recs = $app.findRecordsByFilter(
        'mentorship_slots',
        parts.join(' && '),
        'start_at',
        1000,
        0,
      )
      const slots = []
      for (let i = 0; i < recs.length; i++) {
        slots.push({
          id: recs[i].get('id') + '',
          start_at: recs[i].get('start_at') + '',
          end_at: recs[i].get('end_at') + '',
          status: recs[i].get('status') + '',
        })
      }
      return e.json(200, { ok: true, slots: slots })
    } catch (err) {
      console.error('[admin/mentorias/slots] erro: ' + (err && err.message ? err.message : err))
      return e.json(500, { ok: false, message: 'Erro ao listar os horários.' })
    }
  },
  $apis.requireAuth(),
)
