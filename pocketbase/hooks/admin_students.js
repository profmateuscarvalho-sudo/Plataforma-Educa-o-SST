// Lista alunos para o painel de acessos/admin, com e-mail visível só para
// admins. Paginado no servidor (page/per_page na query, 50 por padrão) —
// antes baixava até 5000 registros numa chamada e saturava o JSVM, atrasando
// todas as outras requisições do backend na mesma janela.
routerAdd(
  'GET',
  '/backend/v1/admin/students',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }

    try {
      var q = e.request.url.query()
      var page = parseInt(q.get('page') || '1', 10)
      var perPage = parseInt(q.get('per_page') || '50', 10)
      if (isNaN(page) || page < 1) page = 1
      if (isNaN(perPage) || perPage < 1 || perPage > 200) perPage = 50
      var search = (q.get('search') || '').trim()
      // Sanitiza aspas para não quebrar o filtro do PocketBase.
      search = search.replace(/["\\]/g, '')

      var filter = "role != 'admin'"
      if (search !== '') {
        filter =
          "role != 'admin' && (name ~ \"" +
          search +
          '" || email ~ "' +
          search +
          '" || phone ~ "' +
          search +
          '")'
      }

      var records = $app.findRecordsByFilter(
        'users',
        filter,
        '-created',
        perPage,
        (page - 1) * perPage,
      )
      // countRecords(col, string) lança TypeError no JSVM (só aceita $dbx.exp);
      // contagem paginada com o MESMO filtro PB das linhas.
      var total = 0
      for (;;) {
        var pgTotal = $app.findRecordsByFilter('users', filter, '-created', 500, total)
        total += pgTotal.length
        if (pgTotal.length < 500) break
      }

      var students = []
      for (var i = 0; i < records.length; i++) {
        var r = records[i]
        students.push({
          id: r.id,
          name: r.getString('name'),
          email: r.getString('email'),
          phone: r.getString('phone'),
          avatar: r.getString('avatar'),
          role: r.getString('role'),
          plan_tier: r.getString('plan_tier'),
          contract_end_date: r.getString('contract_end_date'),
          professional_profile: r.getString('professional_profile'),
          professional_tags: r.get('professional_tags') || [],
          city: r.getString('city'),
          state: r.getString('state'),
          email_verificado: r.getBool('email_verificado'),
          verified: r.getBool('verified'),
          created: r.getString('created'),
          updated: r.getString('updated'),
        })
      }

      return e.json(200, {
        page: page,
        per_page: perPage,
        totalItems: total,
        totalPages: Math.ceil(total / perPage),
        items: students,
      })
    } catch (err) {
      // console.* é o que aparece no stream de hooks (não $app.logger())
      console.error('admin_students: falha na listagem:', err && err.message ? err.message : err)
      return e.json(500, { error: 'Erro ao carregar lista de alunos' })
    }
  },
  $apis.requireAuth(),
)

// Histórico de pagamentos (compras) de UM aluno — usado na seção "Compras"
// do diálogo de edição de aluno no Admin → Alunos.
routerAdd(
  'GET',
  '/backend/v1/admin/students/{id}/compras',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }

    try {
      var alunoId = String(e.request.pathValue('id') || '').trim()
      if (alunoId === '') {
        return e.json(400, { error: 'Aluno não informado' })
      }
      var aluno = $app.findRecordById('users', alunoId)

      var q = e.request.url.query()
      var page = parseInt(q.get('page') || '1', 10)
      var perPage = parseInt(q.get('per_page') || '50', 10)
      if (isNaN(page) || page < 1) page = 1
      if (isNaN(perPage) || perPage < 1 || perPage > 100) perPage = 50

      var records = $app.findRecordsByFilter(
        'payments',
        'user = "' + alunoId + '"',
        '-created',
        perPage,
        (page - 1) * perPage,
      )
      // countRecords(col, string) lança TypeError no JSVM — contagem paginada.
      var total = 0
      for (;;) {
        var pgTotal = $app.findRecordsByFilter(
          'payments',
          'user = "' + alunoId + '"',
          '-created',
          500,
          total,
        )
        total += pgTotal.length
        if (pgTotal.length < 500) break
      }

      var compras = []
      for (var i = 0; i < records.length; i++) {
        var r = records[i]

        // Nome do produto a partir do tipo + id referenciado.
        var tipo = r.getString('product_type')
        var refId = String(r.get('product_id') || '')
        var produto = ''
        if (tipo === 'magazine' && refId !== '') {
          try {
            produto = $app.findRecordById('magazines', refId).getString('title')
          } catch (_) {
            produto = 'Revista'
          }
        } else if (tipo === 'course' && refId !== '') {
          try {
            produto = $app.findRecordById('courses', refId).getString('title')
          } catch (_) {
            produto = 'Curso'
          }
        } else if (tipo === 'mentorship' && refId !== '') {
          try {
            produto = $app.findRecordById('mentorships', refId).getString('title')
          } catch (_) {
            produto = 'Mentoria'
          }
        } else if (tipo === 'subscription') {
          var tier = r.getString('plan_tier')
          produto = tier === 'ouro' ? 'Plano Ouro' : tier === 'prata' ? 'Plano Prata' : 'Assinatura'
        }
        if (produto === '') produto = tipo

        var forma = ''
        var nParc = Number(r.get('installments') || 0)
        var metodo = r.getString('payment_method')
        if (metodo === 'credit_card' || nParc > 1) {
          forma = 'Cartão' + (nParc > 1 ? ' ' + nParc + 'x' : '')
        } else if (metodo === 'pix') {
          forma = 'Pix'
        } else if (metodo === 'bank_slip') {
          forma = 'Boleto'
        } else if (metodo !== '') {
          forma = metodo
        }

        var valor = Number(r.get('amount') || 0)

        compras.push({
          id: r.id,
          produto_tipo: tipo,
          produto_nome: produto,
          valor: valor,
          forma: forma,
          status: r.getString('status'),
          data: r.getString('created'),
        })
      }

      return e.json(200, {
        aluno: { id: aluno.id, name: aluno.getString('name'), email: aluno.getString('email') },
        page: page,
        per_page: perPage,
        totalItems: total,
        totalPages: Math.ceil(total / perPage),
        items: compras,
      })
    } catch (err) {
      console.error(
        'admin_students: falha ao carregar compras:',
        err && err.message ? err.message : err,
      )
      return e.json(500, { error: 'Erro ao carregar histórico de compras' })
    }
  },
  $apis.requireAuth(),
)
