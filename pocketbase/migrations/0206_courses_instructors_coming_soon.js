// ---------------------------------------------------------------------------
// 0206 — CURSOS, PASSO 1A: instrutores, em breve e rótulo de lançamento.
//
// Em "courses" adiciona:
//   - instructors (relation múltipla -> coleção "instructors")
//   - coming_soon (bool, padrão false — NUNCA required, bool false vira blank)
//   - launch_label (text curto, ex.: "Março de 2027")
//
// Regras de leitura: "instructors" passa a ter listRule/viewRule = "" (público,
// como "courses" já é). create/update/delete de instructors continuam admin.
//
// Padrão da 0193: cria os campos primeiro, salva, e SÓ DEPOIS grava as regras
// (regra citando campo inexistente morre com "unknown field"). Idempotente:
// pula campo que já exista. NENHUM índice criado (sem CREATE INDEX e sem
// col.addIndex) — o erro da rodada anterior foi um index citando coluna que
// não existia.
//
// coming_soon=true não abre aula para aluno no backend: guard em
// access_guard.js (courses/lessons/modules/materials) — admin vê tudo.
// ---------------------------------------------------------------------------

migrate(
  (app) => {
    // --- 1. courses: campos novos (idempotente) ---
    let courses = null
    try {
      courses = app.findCollectionByNameOrId('courses')
    } catch (_) {
      courses = null
    }
    if (!courses) throw new Error('[0206] coleção courses não encontrada')

    let mudouCourses = false

    if (!courses.fields.getByName('instructors')) {
      courses.fields.add(
        new RelationField({
          name: 'instructors',
          collectionId: app.findCollectionByNameOrId('instructors').id,
          required: false,
          maxSelect: 10,
          cascadeDelete: false,
        }),
      )
      mudouCourses = true
    }

    if (!courses.fields.getByName('coming_soon')) {
      courses.fields.add(
        new BoolField({
          name: 'coming_soon',
          required: false,
        }),
      )
      mudouCourses = true
    }

    if (!courses.fields.getByName('launch_label')) {
      courses.fields.add(
        new TextField({
          name: 'launch_label',
          max: 100,
        }),
      )
      mudouCourses = true
    }

    if (mudouCourses) {
      app.save(courses)
      console.log('[0206] campos instructors/coming_soon/launch_label adicionados a courses')
    }

    // --- 2. instructors: leitura pública (list/view = ""), escrita segue admin ---
    let inst = null
    try {
      inst = app.findCollectionByNameOrId('instructors')
    } catch (_) {
      inst = null
    }
    if (inst && (inst.listRule !== '' || inst.viewRule !== '')) {
      inst.listRule = ''
      inst.viewRule = ''
      // create/update/delete NÃO são tocados (seguem "@request.auth.role = 'admin'")
      app.save(inst)
      console.log('[0206] instructors com leitura pública (listRule/viewRule = "")')
    }
  },
  (app) => {
    // down: volta instructors para admin-only e remove os campos de courses
    try {
      const inst = app.findCollectionByNameOrId('instructors')
      inst.listRule = "@request.auth.role = 'admin'"
      inst.viewRule = "@request.auth.role = 'admin'"
      app.save(inst)
    } catch (_) {}
    try {
      const courses = app.findCollectionByNameOrId('courses')
      if (courses.fields.getByName('instructors')) {
        courses.fields.removeByName('instructors')
      }
      if (courses.fields.getByName('coming_soon')) {
        courses.fields.removeByName('coming_soon')
      }
      if (courses.fields.getByName('launch_label')) {
        courses.fields.removeByName('launch_label')
      }
      app.save(courses)
    } catch (_) {}
  },
)
