// ---------------------------------------------------------------------------
// partner_empresas_rota.js — EMPRESAS PARCEIRAS: rota admin de listagem.
//
// GET /backend/v1/admin/empresas (padrão das outras rotas admin
// /backend/v1/admin/*, exigindo role admin NO PRÓPRIO handler — mesmo padrão
// de vouchers.js/cupons.js). Lista as empresas com vagas usadas/total e, por
// empresa, os funcionários vinculados (nome, e-mail, data de cadastro,
// último acesso quando o campo existir). Contagens EM MEMÓRIA.
//
// REGRAS JSVM: toda a lógica INLINE no callback (sem referências top-level).
// ---------------------------------------------------------------------------

routerAdd(
  'GET',
  '/backend/v1/admin/empresas',
  (e) => {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.forbiddenError('Acesso restrito a administradores')
    }

    try {
      var hoje = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)

      // Mapa de usuários vinculados por empresa, carregado UMA vez (memória).
      var porEmpresa = {}
      var off = 0
      for (;;) {
        var pg = $app.findRecordsByFilter('users', 'partner_company != ""', '-created', 200, off)
        if (!pg || !pg.length) break
        for (var j = 0; j < pg.length; j++) {
          var u = pg[j]
          var empId = String(u.getString('partner_company') || '')
          if (!empId) continue
          var fimU = String(u.getString('contract_end_date') || '')
            .trim()
            .slice(0, 10)
          if (!porEmpresa[empId]) porEmpresa[empId] = { total: 0, ativos: 0, funcionarios: [] }
          porEmpresa[empId].total++
          if (fimU !== '' && fimU >= hoje) porEmpresa[empId].ativos++

          var nome = ''
          try {
            nome = String(u.getString('name') || '')
          } catch (_) {}
          var email = ''
          try {
            email = String(u.getString('email') || '')
          } catch (_) {}
          var criado = ''
          try {
            criado = String(u.get('created') || '')
          } catch (_) {}
          var ultimoAcesso = ''
          try {
            ultimoAcesso = String(u.get('last_reset_sent_at') || '')
          } catch (_) {}
          ultimoAcesso = '' // campo de último acesso não existe no schema de users

          porEmpresa[empId].funcionarios.push({
            id: u.id,
            name: nome,
            email: email,
            registered_at: criado,
            last_access: ultimoAcesso,
          })
        }
        if (pg.length < 200) break
        off += 200
      }

      var empresas = $app.findRecordsByFilter('partner_companies', '', '-created', 500, 0)
      var items = []
      for (var i = 0; i < empresas.length; i++) {
        var emp = empresas[i]
        var info = porEmpresa[emp.id] || { total: 0, ativos: 0, funcionarios: [] }
        var seats = Math.floor(Number(emp.getFloat('seats') || 0))
        items.push({
          id: emp.id,
          name: emp.getString('name'),
          domains: emp.getString('domains'),
          plan_tier: emp.getString('plan_tier'),
          contract_end_date: String(emp.getString('contract_end_date') || '')
            .trim()
            .slice(0, 10),
          seats: seats,
          active: emp.getBool('active'),
          notes: emp.getString('notes'),
          created: emp.getString('created'),
          seats_used: info.total,
          seats_unlimited: seats === 0,
          active_employees: info.ativos,
          employees: info.funcionarios,
        })
      }

      return e.json(200, { items: items })
    } catch (err) {
      console.error('[empresas] falha na listagem admin:', err && err.message ? err.message : err)
      return e.json(500, { error: 'Erro ao carregar empresas' })
    }
  },
  $apis.requireAuth(),
)
