// v0.0.563+ — Corrige "Only superusers can perform this action" em /admin/cupons
// As coleções vouchers/coupons ficaram com regras null (só superuser), mas o admin
// da plataforma é usuário comum com role="admin". Aqui apenas definimos as regras
// (operação idempotente por natureza — aplicar sempre, sem índices, sem tocar campos).

const ADMIN_RULE = '@request.auth.id != "" && @request.auth.role = "admin"'

migrate(
  (app) => {
    // vouchers e coupons: CRUD completo pelo admin da plataforma
    ;['vouchers', 'coupons'].forEach((name) => {
      const col = app.findCollectionByNameOrId(name)
      col.listRule = ADMIN_RULE
      col.viewRule = ADMIN_RULE
      col.createRule = ADMIN_RULE
      col.updateRule = ADMIN_RULE
      col.deleteRule = ADMIN_RULE
      app.save(col)
    })

    // voucher_redemptions: somente leitura pelo admin (create/update/delete
    // permanecem null — apenas o servidor grava, via hooks)
    const redemptions = app.findCollectionByNameOrId('voucher_redemptions')
    redemptions.listRule = ADMIN_RULE
    redemptions.viewRule = ADMIN_RULE
    app.save(redemptions)
  },
  (app) => {
    // down: volta ao estado anterior (null = só superuser)
    ;['vouchers', 'coupons'].forEach((name) => {
      const col = app.findCollectionByNameOrId(name)
      col.listRule = null
      col.viewRule = null
      col.createRule = null
      col.updateRule = null
      col.deleteRule = null
      app.save(col)
    })
    const redemptions = app.findCollectionByNameOrId('voucher_redemptions')
    redemptions.listRule = null
    redemptions.viewRule = null
    app.save(redemptions)
  },
)
