// ---------------------------------------------------------------------------
// 0160 — MENTORIA GOOGLE MEET + E-MAILS (rodada 1, só backend)
//
// Campos novos em mentorship_bookings (coleção real já existente — a spec do
// usuário falava em mentoria_horarios/mentoria_sessoes, mapeada para
// mentorship_slots/mentorship_bookings):
//   meet_link (url)             — hangoutLink do Google Meet
//   event_html_link (url)       — link do evento (Adicionar à agenda)
//   google_event_id (text)      — id do evento na agenda
//   link_status (text)          — '' | 'ok' | 'pendente' | 'erro_link' | 'falha_final'
//   meet_tentativas (number)    — contador de retry (máx. 5)
//   email_confirmacao_enviado / lembrete_24h_enviado / lembrete_1h_enviado (bool)
//   log_integracao (json)       — trilha de auditoria da integração
//
// Regras de API: mentorado vê só as próprias sessões; admin vê tudo. Mentor
// acessa as suas pela rota /backend/v1/mentorias/minhas-sessoes (mentor não é
// usuário da coleção users, então não entra na regra de listagem).
// google_event_id e log_integracao ficam ocultos para não-admin via record.hide
// (hook mentorship_meet.js), coerente com access_guard.js; meet_link só sai
// quando status = 'confirmado'.
//
// JSVM: callback migrate(app) recebe (app) — $app NÃO existe aqui. Campos só
// são adicionados se não existirem (iteração em col.fields — getByName não
// lança exceção para campo inexistente nesta plataforma).
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    var col = app.findCollectionByNameOrId('mentorship_bookings')

    var existentes = {}
    try {
      for (var i = 0; i < col.fields.length; i++) {
        existentes[String(col.fields[i].name)] = true
      }
    } catch (_) {
      existentes = {}
    }

    var novos = [
      new URLField({ name: 'meet_link' }),
      new URLField({ name: 'event_html_link' }),
      new TextField({ name: 'google_event_id' }),
      new TextField({ name: 'link_status' }),
      new NumberField({ name: 'meet_tentativas', onlyInt: true }),
      new BoolField({ name: 'email_confirmacao_enviado' }),
      new BoolField({ name: 'lembrete_24h_enviado' }),
      new BoolField({ name: 'lembrete_1h_enviado' }),
      new JSONField({ name: 'log_integracao' }),
    ]
    for (var j = 0; j < novos.length; j++) {
      if (existentes[novos[j].name]) continue
      try {
        col.fields.add(novos[j])
      } catch (addErr) {
        console.error('[0160] falha ao adicionar campo ' + novos[j].name + ': ' + addErr.message)
        throw addErr
      }
    }

    // Regras de leitura: dono da reserva (mentorado) ou admin.
    try {
      col.listRule = "user = @request.auth.id || @request.auth.role = 'admin'"
      col.viewRule = "user = @request.auth.id || @request.auth.role = 'admin'"
    } catch (ruleErr) {
      console.error('[0160] falha ao aplicar regras: ' + ruleErr.message)
      throw ruleErr
    }

    app.save(col)
  },
  (app) => {
    var col = app.findCollectionByNameOrId('mentorship_bookings')
    var nomes = [
      'meet_link',
      'event_html_link',
      'google_event_id',
      'link_status',
      'meet_tentativas',
      'email_confirmacao_enviado',
      'lembrete_24h_enviado',
      'lembrete_1h_enviado',
      'log_integracao',
    ]
    for (var k = 0; k < nomes.length; k++) {
      try {
        col.fields.removeByName(nomes[k])
      } catch (_) {}
    }
    app.save(col)
  },
)
