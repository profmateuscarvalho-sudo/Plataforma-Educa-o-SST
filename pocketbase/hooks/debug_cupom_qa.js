// TEMPORÁRIO — sonda de QA do desconto (SEM cobrar no iPag). REMOVER antes do commit.
// GET /backend/v1/_qa_cupom?code=&product_type=&amount=
// Replica a matemática de desconto usada nas rotas de cobrança e devolve
// {ok, server_amount, discount, final, final_ok} sem criar payment.
routerAdd('GET', '/backend/v1/_qa_cupom', (e) => {
  var q = {}
  try {
    q = e.requestInfo().query || {}
  } catch (_) {}
  var code = String(q.code || '')
    .trim()
    .toUpperCase()
  var productType = String(q.product_type || '')
    .trim()
    .toLowerCase()
  var amount = Number(q.amount || 0)
  if (!code || !productType || !(amount > 0)) {
    return e.json(400, { ok: false, error: 'code, product_type e amount são obrigatórios' })
  }

  var achados = []
  try {
    achados = $app.findRecordsByFilter('coupons', "code = '" + code + "'", '-created', 1, 0)
  } catch (qErr) {
    return e.json(500, { ok: false, error: qErr.message })
  }
  if (!achados.length) return e.json(404, { ok: false, error: 'Cupom inválido' })
  var cupom = achados[0]
  var ativo = false
  try {
    ativo = cupom.getBool('active')
  } catch (_) {}
  if (!ativo) return e.json(400, { ok: false, error: 'Cupom inválido (inativo)' })

  var expStr = ''
  try {
    expStr = String(cupom.get('expires_at') || '').trim()
  } catch (_) {}
  if (expStr && !isNaN(Date.parse(expStr)) && Date.parse(expStr) <= Date.now()) {
    return e.json(400, { ok: false, error: 'Cupom vencido' })
  }

  var aplica = []
  try {
    aplica = cupom.get('applies_to') || []
  } catch (_) {}
  var cobre = false
  for (var i = 0; i < aplica.length; i++) {
    if (String(aplica[i]) === productType) cobre = true
  }
  if (!cobre) return e.json(400, { ok: false, error: 'Cupom não vale para este produto' })

  var maxUses = 0
  try {
    maxUses = Number(cupom.get('max_uses') || 0)
    if (isNaN(maxUses) || maxUses < 0) maxUses = 0
  } catch (_) {}
  if (maxUses > 0) {
    var limiteIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    var usados = 0
    try {
      var rp = $app
        .db()
        .newQuery(
          "SELECT COUNT(*) AS n FROM payments WHERE coupon_code = {:code} AND status = 'paid'",
        )
        .bind({ code: code })
        .one()
      var rq = $app
        .db()
        .newQuery(
          "SELECT COUNT(*) AS n FROM payments WHERE coupon_code = {:code} AND status = 'pending' AND created >= {:limite}",
        )
        .bind({ code: code, limite: limiteIso })
        .one()
      usados = Number(rp.n || 0) + Number(rq.n || 0)
    } catch (dbErr) {
      return e.json(500, { ok: false, error: dbErr.message })
    }
    if (usados >= maxUses) return e.json(400, { ok: false, error: 'Cupom esgotado' })
  }

  var tipo = ''
  try {
    tipo = String(cupom.getString('discount_type') || '')
  } catch (_) {}
  var valor = 0
  try {
    valor = Number(cupom.get('discount_value') || 0)
  } catch (_) {}

  var discount = 0
  if (tipo === 'percent' && valor > 0) {
    discount = Math.round(((amount * Math.min(100, valor)) / 100) * 100) / 100
  } else if (tipo === 'fixed' && valor > 0) {
    discount = Math.round(Math.min(valor, amount) * 100) / 100
  }
  if (discount > 0 && amount - discount < 5) {
    discount = Math.round((amount - 5) * 100) / 100
    if (discount < 0) discount = 0
  }
  var final = Math.round((amount - discount) * 100) / 100

  return e.json(200, {
    ok: true,
    server_amount: amount,
    discount: discount,
    final: final,
    final_ok: final >= 5,
    tipo: tipo,
    valor: valor,
  })
})
