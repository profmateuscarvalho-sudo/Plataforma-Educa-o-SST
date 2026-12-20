// Página admin /admin/cupons — "Cupons e Vouchers", duas abas.
// Vouchers: acesso concedido (coleção vouchers). Cupons: desconto em
// pagamento (coleção coupons). Dados das rotas server-side admin.
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import VouchersTab from '@/components/admin/VouchersTab'
import CuponsTab from '@/components/admin/CuponsTab'

export default function AdminCupons() {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Cupons e Vouchers</h2>
        <p className="mt-1 text-muted-foreground">
          Vouchers concedem dias de acesso (Prata/Ouro); cupons dão desconto no pagamento.
        </p>
      </div>
      <Tabs defaultValue="vouchers">
        <TabsList>
          <TabsTrigger value="vouchers">Vouchers</TabsTrigger>
          <TabsTrigger value="cupons">Cupons</TabsTrigger>
        </TabsList>
        <TabsContent value="vouchers">
          <VouchersTab />
        </TabsContent>
        <TabsContent value="cupons">
          <CuponsTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}
