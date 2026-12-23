import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getErrorMessage } from '@/lib/form-errors'
import { formatCpf, sanitizeCpf, validateCpf } from '@/lib/cpf'
import { emitCertificate } from '@/services/certificates'
import { Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

interface CertificateEmitModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  courseId: string
  defaultName: string
}

/**
 * Modal de emissão do certificado do curso (Passo 2A).
 * Pré-preenche o nome da conta, pede CPF mascarado e emite via
 * POST /backend/v1/certificados/emitir. Sucesso navega para
 * /plataforma/certificados/{id}. Erros da rota em português.
 */
export function CertificateEmitModal({
  open,
  onOpenChange,
  courseId,
  defaultName,
}: CertificateEmitModalProps) {
  const navigate = useNavigate()
  const [name, setName] = useState(defaultName)
  const [cpf, setCpf] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setName(defaultName)
      setCpf('')
      setError(null)
    }
  }, [open, defaultName])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)

    const nome = name.trim()
    if (nome.split(/\s+/).filter(Boolean).length < 2) {
      setError('Informe o nome completo (pelo menos duas palavras).')
      return
    }

    const cpfCheck = validateCpf(cpf)
    if (!cpfCheck.valid) {
      setError(cpfCheck.error || 'CPF inválido. Verifique os números e tente novamente.')
      return
    }

    setSaving(true)
    try {
      const res = await emitCertificate(courseId, nome, formatCpf(cpf))
      onOpenChange(false)
      if (res?.certificado_id) {
        navigate(`/plataforma/certificados/${res.certificado_id}`)
      }
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">
            Confira como seu nome vai sair no certificado
          </DialogTitle>
          <DialogDescription>
            Esses dados serão impressos no certificado e não poderão ser alterados depois.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="cert-nome">Nome completo</Label>
            <Input
              id="cert-nome"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cert-cpf">CPF</Label>
            <Input
              id="cert-cpf"
              value={cpf}
              onChange={(e) => setCpf(formatCpf(e.target.value))}
              onBlur={() => setCpf((v) => formatCpf(v))}
              placeholder="000.000.000-00"
              inputMode="numeric"
              autoComplete="off"
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}

          <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-[48px] sm:w-auto w-full"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving || !name.trim() || sanitizeCpf(cpf).length !== 11}
              className="min-h-[48px] sm:w-auto w-full bg-[#E8792B] hover:bg-[#E8792B]/90 text-white"
            >
              {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Emitir certificado
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
