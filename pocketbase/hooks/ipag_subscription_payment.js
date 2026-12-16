// DESATIVADA (segurança, decisão do dono): antes esta rota criava um payment
// com status='paid' DIRETO no banco (sem cobrar no iPag) para qualquer
// usuário autenticado — brecha de pagamento fechada. Não existe uso real no
// frontend (nenhuma chamada a /backend/v1/ipag/subscription/pay em src/).
// Middleware de auth mantido de propósito: usuário autenticado NÃO-admin
// recebe 403 no handler; anônimo, 401.
routerAdd(
  'POST',
  '/backend/v1/ipag/subscription/pay',
  (e) => {
    return e.json(403, { error: 'Rota desativada por segurança.' })
  },
  $apis.requireAuth(),
)
