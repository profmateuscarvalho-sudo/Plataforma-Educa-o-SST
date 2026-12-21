// ---------------------------------------------------------------------------
// 0212 — DESATIVAR o cupom de teste TESTECLAUDE (dono: "se existir, deixe-o
// DESATIVADO (active=false); não apagar"). Idempotente: só toca no registro
// quando active=true; em execução seguinte não faz nada (no-op). Em banco
// novo (sem o cupom) também é no-op.
// ---------------------------------------------------------------------------
migrate(
  (app) => {
    var existentes = []
    try {
      existentes = app.findRecordsByFilter(
        'coupons',
        "code = 'TESTECLAUDE' && active = true",
        '',
        200,
        0,
      )
    } catch (err) {
      console.log('[0212] falha ao buscar cupom de teste: ' + err.message)
    }
    for (var i = 0; i < existentes.length; i++) {
      try {
        existentes[i].set('active', false)
        app.save(existentes[i])
        console.log('[0212] cupom TESTECLAUDE desativado (active=false)')
      } catch (err2) {
        console.log('[0212] falha ao desativar TESTECLAUDE: ' + err2.message)
      }
    }
  },
  (app) => {
    // down: reativa (reverso da operação de cima; só toca se active=false)
    var existentes = []
    try {
      existentes = app.findRecordsByFilter(
        'coupons',
        "code = 'TESTECLAUDE' && active = false",
        '',
        200,
        0,
      )
    } catch (err) {
      console.log('[0212 down] falha ao buscar cupom de teste: ' + err.message)
    }
    for (var i = 0; i < existentes.length; i++) {
      try {
        existentes[i].set('active', true)
        app.save(existentes[i])
        console.log('[0212 down] cupom TESTECLAUDE reativado')
      } catch (err2) {
        console.log('[0212 down] falha ao reativar TESTECLAUDE: ' + err2.message)
      }
    }
  },
)
