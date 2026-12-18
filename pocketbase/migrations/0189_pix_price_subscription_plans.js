// Preço do Pix configurável por plano (decisão do Mateus: Prata anual 144 → 149).
//
// Novo campo opcional `pix_price` (número) em subscription_plans:
//   - preenchido (> 0): é o valor do Pix daquele plano;
//   - vazio/0: mantém a regra atual (12 × mensal com 20% de desconto, arredondado para cima).
// Migração idempotente: só cria o campo se ele não existir. Nenhum plano é alterado aqui
// — o valor 149 do Prata é preenchido pelo admin em "Planos de Assinatura".
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('subscription_plans')
    if (!col.fields.getByName('pix_price')) {
      col.fields.add(new NumberField({ name: 'pix_price', onlyInt: false }))
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('subscription_plans')
    const f = col.fields.getByName('pix_price')
    if (f) {
      col.fields.removeByName('pix_price')
      app.save(col)
    }
  },
)
