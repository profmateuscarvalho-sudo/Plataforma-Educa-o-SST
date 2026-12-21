// Painel lateral (Sheet) "Assistentes" — /admin/colunistas, ação na linha de
// cada colunista. Mesmo padrão do painel de empresa (/admin/empresas). Reusa
// MeusAssistentesSection enviando o columnist_id do colunista da linha — a
// rota valida no servidor que o chamador é admin.
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { MeusAssistentesSection } from '@/components/colunista/MeusAssistentesSection'
import type { ColunistaAdmin } from '@/services/admin-colunistas'

interface AssistentesSheetProps {
  colunista: ColunistaAdmin | null
  open: boolean
  onClose: () => void
}

export function AssistentesSheet({ colunista, open, onClose }: AssistentesSheetProps) {
  if (!colunista) return null

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="pb-2">
          <SheetTitle className="flex flex-wrap items-baseline gap-x-2">
            <span>Assistentes</span>
            <span className="text-sm font-normal text-muted-foreground">
              {colunista.column_name || colunista.name}
            </span>
          </SheetTitle>
          <SheetDescription>
            Pessoas que podem escrever e enviar artigos em nome de {colunista.name} (
            {colunista.email}).
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 pb-6">
          <MeusAssistentesSection columnistId={colunista.id} variante="admin" />
        </div>

        <div className="border-t border-slate-200 pt-3">
          <Button type="button" variant="outline" onClick={onClose} className="w-full">
            Fechar
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
