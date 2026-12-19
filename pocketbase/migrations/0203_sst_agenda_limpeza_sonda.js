// ============================================================================
// 0203 — limpeza do registro de teste da sonda QA (idempotente)
// ----------------------------------------------------------------------------
// Durante a validação do passo 1 (backend) da Agenda SST, uma rota/cron de
// QA criou um registro de teste "[QA] Sonda Agenda SST" na coleção
// sst_agenda. Esta migração o remove — seleção por título exato, portanto
// no-op em qualquer cópia do projeto onde ele não exista.
// ============================================================================
migrate(
  (app) => {
    try {
      var col = app.findCollectionByNameOrId('sst_agenda')
      var lixo = app.findRecordsByFilter(col, "title = '[QA] Sonda Agenda SST'", '', 0, 0)
      for (var i = 0; i < lixo.length; i++) {
        app.delete(lixo[i])
      }
      if (lixo.length > 0) {
        console.log('[0203] registros de teste da sonda removidos: ' + lixo.length)
      }
    } catch (err) {
      console.log('[0203] nada a limpar: ' + (err && err.message ? err.message : err))
    }
  },
  (app) => {
    // down: nada a desfazer
  },
)
