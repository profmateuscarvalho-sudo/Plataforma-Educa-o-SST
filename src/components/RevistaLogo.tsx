import logoRevistaSrc from '@/assets/logo-revista-educacao-sst-928ac.png'
import { cn } from '@/lib/utils'

/**
 * Logo oficial da Revista Educação SST (PNG transparente, funciona em fundo
 * claro e escuro). Único ponto de importação do asset — use sempre este
 * componente no site público.
 *
 * Fonte do arquivo: public/brand/logo-revista-educacao-sst.png (2400px de largura).
 */
export function RevistaLogo({
  className,
  priority = false,
}: {
  className?: string
  priority?: boolean
}) {
  return (
    <img
      src={logoRevistaSrc}
      alt="Revista Educação SST"
      width={2400}
      height={690}
      className={cn('w-auto object-contain select-none block max-w-none', className)}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
    />
  )
}
