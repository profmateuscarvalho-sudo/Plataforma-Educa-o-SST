// Página admin /admin/empresas — "Empresas parceiras".
// Lista da rota server-side GET /backend/v1/admin/empresas; criação/edição
// gravam direto na coleção partner_companies (regras só-admin).
import EmpresasTab from '@/components/admin/EmpresasTab'

export default function AdminEmpresas() {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Empresas parceiras</h2>
        <p className="mt-1 text-muted-foreground">
          Convênios por domínio de e-mail: quem se cadastra com um e-mail confirmado no domínio
          recebe o plano do contrato automaticamente.
        </p>
      </div>
      <EmpresasTab />
    </div>
  )
}
