import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { BadgeCheck } from 'lucide-react'

/**
 * Passo 2A — rota provisória /plataforma/certificados/:id.
 * Página simples "Certificado emitido"; a página real do certificado
 * (layout impresso, validação por código) vem no próximo passo.
 */
export default function CertificateIssued() {
  const { id } = useParams<{ id: string }>()

  return (
    <div className="min-h-dvh bg-background text-foreground flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center bg-card border border-border rounded-[28px] p-8 md:p-12 space-y-4">
        <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto bg-[#E3F1E9] text-[#1F6B4A] dark:bg-[#1F6B4A]/20 dark:text-[#E3F1E9]">
          <BadgeCheck className="w-10 h-10" />
        </div>
        <h1 className="text-3xl font-serif font-semibold">Certificado emitido</h1>
        <p className="text-muted-foreground">
          Seu certificado deste curso foi emitido com sucesso.
          {id ? (
            <>
              {' '}
              Código de verificação: <span className="font-mono text-foreground">{id}</span>
            </>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground">
          A página completa do certificado será publicada na próxima etapa.
        </p>
        <Button asChild className="min-h-[48px] rounded-full">
          <Link to="/plataforma">Voltar ao Hub de estudos</Link>
        </Button>
      </div>
    </div>
  )
}
