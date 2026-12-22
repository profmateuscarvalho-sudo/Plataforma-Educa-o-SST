/// <reference lib="es2018" />
// MIGRAÇÃO 0222 — CURSOS · PÁGINA DE VENDA, PASSO 1
// Campos novos para a página de venda dos cursos (idempotente, truthiness,
// sem índices — padrão 0191/0193/0216):
//   courses: subtitle, intro, outcomes, workload, level
//   modules: description, topics
// Leitura pública: não mexe nas regras — herda as list/view já existentes.
migrate(
  (app) => {
    const courses = app.findCollectionByNameOrId('courses')
    if (!courses.fields.getByName('subtitle')) {
      courses.fields.add(new TextField({ name: 'subtitle', max: 160 }))
    }
    if (!courses.fields.getByName('intro')) {
      courses.fields.add(new TextField({ name: 'intro', max: 4000 }))
    }
    if (!courses.fields.getByName('outcomes')) {
      courses.fields.add(new TextField({ name: 'outcomes', max: 4000 }))
    }
    if (!courses.fields.getByName('workload')) {
      courses.fields.add(new TextField({ name: 'workload', max: 80 }))
    }
    if (!courses.fields.getByName('level')) {
      courses.fields.add(new TextField({ name: 'level', max: 80 }))
    }
    app.save(courses)

    const modules = app.findCollectionByNameOrId('modules')
    if (!modules.fields.getByName('description')) {
      modules.fields.add(new TextField({ name: 'description', max: 500 }))
    }
    if (!modules.fields.getByName('topics')) {
      modules.fields.add(new TextField({ name: 'topics', max: 4000 }))
    }
    app.save(modules)
  },
  (app) => {
    const courses = app.findCollectionByNameOrId('courses')
    const cSubtitle = courses.fields.getByName('subtitle')
    const cIntro = courses.fields.getByName('intro')
    const cOutcomes = courses.fields.getByName('outcomes')
    const cWorkload = courses.fields.getByName('workload')
    const cLevel = courses.fields.getByName('level')
    if (cSubtitle) courses.fields.removeByName('subtitle')
    if (cIntro) courses.fields.removeByName('intro')
    if (cOutcomes) courses.fields.removeByName('outcomes')
    if (cWorkload) courses.fields.removeByName('workload')
    if (cLevel) courses.fields.removeByName('level')
    app.save(courses)

    const modules = app.findCollectionByNameOrId('modules')
    const mDescription = modules.fields.getByName('description')
    const mTopics = modules.fields.getByName('topics')
    if (mDescription) modules.fields.removeByName('description')
    if (mTopics) modules.fields.removeByName('topics')
    app.save(modules)
  },
)
