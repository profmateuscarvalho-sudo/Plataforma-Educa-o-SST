// 0150 — Oculta registros de teste ("QA" / "[TESTE]") da listagem e visualização
// públicas de `mentors` (campo `name`) e `mentorships` (campo `title`).
// Nenhum registro é apagado: apenas as regras list/view passam a filtrar.
// Idempotente: se a regra já contém a exclusão, nada é reaplicado.
// Superusuário não passa pelas regras; admins autenticados (role='admin')
// continuam enxergando os registros de teste no painel.
migrate(
  (app) => {
    const configs = [
      { collection: 'mentors', field: 'name' },
      { collection: 'mentorships', field: 'title' },
    ]

    configs.forEach((cfg) => {
      const col = app.findCollectionByNameOrId(cfg.collection)

      // Já aplicado? Não reaplica (idempotência).
      if (typeof col.listRule === 'string' && col.listRule.indexOf('TESTE') !== -1) {
        console.log('0150: regra de ' + cfg.collection + ' já contém a exclusão, pulando')
        return
      }

      // Regra pública com exclusão: `~` é case-insensitive; colchetes escapados.
      const hidden = '(' + cfg.field + " !~ 'QA' && " + cfg.field + " !~ '\\[TESTE\\]')"
      const rule = hidden + " || @request.auth.role = 'admin'"

      col.listRule = rule
      col.viewRule = rule
      app.save(col)
      console.log('0150: regras list/view atualizadas em ' + cfg.collection)
    })
  },
  (app) => {
    const configs = [
      { collection: 'mentors', field: 'name' },
      { collection: 'mentorships', field: 'title' },
    ]

    configs.forEach((cfg) => {
      const col = app.findCollectionByNameOrId(cfg.collection)
      col.listRule = ''
      col.viewRule = ''
      app.save(col)
    })
  },
)
