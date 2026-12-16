// ---------------------------------------------------------------------------
// AGENTE DE IA NO HUB — leitura do interruptor (rota pública, sem auth).
// Fonte da verdade: app_settings.key = 'agent_hub_enabled' ('1' = ligado).
// Qualquer valor ausente/inválido cai em DESLIGADO (padrão do dono).
// JSVM: lógica toda inline no callback — sem imports, só globais.
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/public/agent-hub-flag', (e) => {
  try {
    var ligado = false
    try {
      var recs = $app.findRecordsByFilter('app_settings', "key = 'agent_hub_enabled'", '', 1, 0)
      if (recs.length > 0 && String(recs[0].get('value') || '').trim() === '1') {
        ligado = true
      }
    } catch (cfgErr) {
      console.error('[agent-hub-flag] falha ao ler app_settings: ' + cfgErr.message)
    }
    return e.json(200, { enabled: ligado })
  } catch (err) {
    console.error('[agent-hub-flag] falha geral:', err && err.message ? err.message : err)
    return e.json(200, { enabled: false }) // falha ⇒ oculto (fail-closed)
  }
})
