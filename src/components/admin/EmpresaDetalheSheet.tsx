// Painel lateral (Sheet) de detalhe da empresa — /admin/empresas.
// Abre ao clicar numa linha da lista; mostra os funcionários vinculados
// (nome, e-mail, cadastro, último acesso) vindos da rota
// GET /backend/v1/admin/empresas, com busca client-side por nome/e-mail,
// exportação CSV (Blob + download) e "Copiar resumo".
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Copy, Download, Loader2, Search, Users } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import type { EmpresaFuncionario, EmpresaItem } from '@/services/admin-empresas'
import { copiarTexto, dataCurta } from '@/lib/cupons-ui'
import { baixarCsv, dataHoraCurta, resumoTexto, vagasTexto } from '@/lib/empresa-relatorio'

interface EmpresaDetalheSheetProps {
  empresa: EmpresaItem | null
  open: boolean
  onClose: () => void
}

function normaliza(s: string): string {
  return (s || '').trim().toLowerCase()
}

function LinhaFuncionario({ f }: { f: EmpresaFuncionario }) {
  return (
    <TableRow>
      <TableCell className="font-medium">{f.name || '—'}</TableCell>
      <TableCell className="max-w-56 truncate">{f.email || '—'}</TableCell>
      <TableCell className="whitespace-nowrap">{dataHoraCurta(f.registered_at)}</TableCell>
      <TableCell className="whitespace-nowrap">{dataHoraCurta(f.last_access)}</TableCell>
    </TableRow>
  )
}

export function EmpresaDetalheSheet({ empresa, open, onClose }: EmpresaDetalheSheetProps) {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')

  const funcionarios = useMemo<EmpresaFuncionario[]>(
    () => (open && empresa ? empresa.employees || [] : []),
    [open, empresa],
  )

  const filtrados = useMemo(() => {
    const q = normaliza(busca)
    if (!q) return funcionarios
    return funcionarios.filter(
      (f) => normaliza(f.name).includes(q) || normaliza(f.email).includes(q),
    )
  }, [funcionarios, busca])

  if (!empresa) return null

  const contrato = empresa.contract_end_date ? dataCurta(empresa.contract_end_date) : '—'

  const copiar = async () => {
    const ok = await copiarTexto(resumoTexto(empresa))
    if (ok) {
      toast({ title: 'Copiado' })
    } else {
      toast({
        title: 'Não foi possível copiar',
        description: 'Copie manualmente a partir da tela.',
        variant: 'destructive',
      })
    }
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-hidden sm:max-w-xl">
        <SheetHeader className="pb-4">
          <SheetTitle className="flex flex-wrap items-baseline gap-x-2">
            <span>{empresa.name}</span>
            <span className="text-sm font-normal text-muted-foreground">
              Vagas: {vagasTexto(empresa)} · Contrato até {contrato}
            </span>
          </SheetTitle>
          <SheetDescription className="sr-only">
            Funcionários vinculados à empresa {empresa.name}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-wrap items-center gap-2 pb-3">
          <div className="relative min-w-52 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou e-mail"
              aria-label="Buscar funcionário por nome ou e-mail"
              className="pl-9"
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => baixarCsv(empresa)}>
            <Download className="mr-1 h-4 w-4" /> Exportar relatório (CSV)
          </Button>
          <Button variant="outline" size="sm" onClick={copiar}>
            <Copy className="mr-1 h-4 w-4" /> Copiar resumo
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {filtrados.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              <Users className="mx-auto mb-2 h-6 w-6 text-muted-foreground/60" />
              {funcionarios.length === 0
                ? 'Nenhum funcionário vinculado a esta empresa ainda.'
                : 'Nenhum funcionário encontrado para a busca.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Cadastro</TableHead>
                  <TableHead>Último acesso</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtrados.map((f) => (
                  <LinhaFuncionario key={f.id} f={f} />
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {(funcionarios.length > 0 || busca) && (
          <p className="pt-3 text-xs text-muted-foreground">
            {filtrados.length} de {funcionarios.length} funcionário(s)
            {empresa.seats_unlimited ? ' · vagas ilimitadas' : ''}
          </p>
        )}
      </SheetContent>
    </Sheet>
  )
}
