/// <reference lib="es2018" />
// MIGRAÇÃO 0223 — CURSOS · PÁGINA DE VENDA, PASSO 3 (leitura pública do currículo)
// A página de venda /cursos/:id (anônima) precisa listar módulos e títulos de
// aulas. Hoje modules/lessons só leem autenticado — libera leitura pública:
//   modules: list/view ""
//   lessons: list/view "" (panda_video_id continua escondido para não-liberados
//            pelo access_guard.js, que roda também no anônimo — nível 1)
// Padrão idempotente: checagem por truthiness, sem índices.
migrate(
  (app) => {
    const modules = app.findCollectionByNameOrId('modules')
    if (!modules.listRule) modules.set('listRule', '')
    if (!modules.viewRule) modules.set('viewRule', '')
    app.save(modules)

    const lessons = app.findCollectionByNameOrId('lessons')
    if (!lessons.listRule) lessons.set('listRule', '')
    if (!lessons.viewRule) lessons.set('viewRule', '')
    app.save(lessons)
  },
  (app) => {
    const modules = app.findCollectionByNameOrId('modules')
    modules.set('listRule', "@request.auth.id != ''")
    modules.set('viewRule', "@request.auth.id != ''")
    app.save(modules)

    const lessons = app.findCollectionByNameOrId('lessons')
    lessons.set('listRule', "@request.auth.id != ''")
    lessons.set('viewRule', "@request.auth.id != ''")
    app.save(lessons)
  },
)
