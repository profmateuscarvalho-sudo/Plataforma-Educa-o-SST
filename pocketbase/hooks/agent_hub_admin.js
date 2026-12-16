// ---------------------------------------------------------------------------
// AGENTE DE IA NO HUB — interruptor no admin (Configurações).
// GET  /backend/v1/admin/agent-hub-flag → { enabled: bool }
// POST /backend/v1/admin/agent-hub-flag → body { enabled: bool } → grava
//        app_settings.key='agent_hub_enabled' como '1'/'0'.
// Somente admin (gate DENTRO do handler; requireAuth trava antes dele).
// JSVM: lógica toda inline no callback — sem imports, só globais.
// ---------------------------------------------------------------------------
routerAdd(
  'GET',
  '/backend/v1/admin/agent-hub-flag',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }
    try {
      var ligado = false
      try {
        var recs = $app.findRecordsByFilter('app_settings', "key = 'agent_hub_enabled'", '', 1, 0)
        if (recs.length > 0 && String(recs[0].get('value') || '').trim() === '1') {
          ligado = true
        }
      } catch (cfgErr) {
        console.error('[agent-hub-admin] falha ao ler app_settings: ' + cfgErr.message)
      }
      return e.json(200, { enabled: ligado })
    } catch (err) {
      console.error('[agent-hub-admin] falha no GET:', err && err.message ? err.message : err)
      return e.json(500, { error: 'Erro ao carregar o interruptor do agente' })
    }
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/admin/agent-hub-flag',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }
    try {
      var body = e.requestInfo().body || {}
      var ligado = body.enabled === true || body.enabled === 'true' || body.enabled === 1
      var valor = ligado ? '1' : '0'
      var existe = null
      try {
        var recs = $app.findRecordsByFilter('app_settings', "key = 'agent_hub_enabled'", '', 1, 0)
        if (recs.length > 0) existe = recs[0]
      } catch (_) {}
      if (existe) {
        existe.set('value', valor)
        $app.save(existe)
      } else {
        var col = $app.findCollectionByNameOrId('app_settings')
        var novo = new Record(col)
        novo.set('key', 'agent_hub_enabled')
        novo.set('value', valor)
        $app.save(novo)
      }
      return e.json(200, { ok: true, enabled: ligado })
    } catch (err) {
      console.error('[agent-hub-admin] falha no POST:', err && err.message ? err.message : err)
      return e.json(500, { error: 'Erro ao salvar o interruptor do agente' })
    }
  },
  $apis.requireAuth(),
)
