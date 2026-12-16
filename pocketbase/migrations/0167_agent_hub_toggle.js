// 0167 — Interruptor "Agente de IA no Hub".
// Guarda em app_settings (coleção criada pela 0154) a chave 'agent_hub_enabled':
// '1' = ligado, '0' (ou ausente) = DESLIGADO — padrão do pedido.
// Nada é apagado; apenas semeia a chave se ela ainda não existir.
migrate(
  (app) => {
    var col
    try {
      col = app.findCollectionByNameOrId('app_settings')
    } catch (e0) {
      // Segurança extra: se a coleção não existir (0154 deve tê-la criado), cria.
      col = new Collection({
        name: 'app_settings',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'key', type: 'text', required: true },
          { name: 'value', type: 'text' },
        ],
      })
      app.save(col)
      col = app.findCollectionByNameOrId('app_settings')
    }

    var existente = null
    try {
      existente = app.findFirstRecordByFilter('app_settings', "key = 'agent_hub_enabled'")
    } catch (e1) {
      existente = null
    }
    if (!existente) {
      var rec = new Record(col)
      rec.set('key', 'agent_hub_enabled')
      rec.set('value', '0') // padrão DESLIGADO
      app.save(rec)
    }
  },
  (app) => {
    // rollback: sem reversão de dados
  },
)
