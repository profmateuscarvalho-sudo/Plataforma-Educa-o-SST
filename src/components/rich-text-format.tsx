import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'

/**
 * Botão de formatação da toolbar compacta do Caderno (PARTE 1B).
 * O comando em si (document.execCommand) fica na página, que devolve o foco
 * ao contentEditable antes de aplicar — a toolbar vive fora da área editável.
 */
export function FormatToolButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void
  title: string
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="h-8 w-8 rounded-full text-[#5C574B] hover:bg-[#F1ECE0] hover:text-foreground"
    >
      {children}
    </Button>
  )
}
