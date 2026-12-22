// MODAL DE INTERESSE EM MENTORIA (deslogado) — Passo 2 do módulo INTERESSE.
// Nome + e-mail obrigatórios, WhatsApp opcional; envia ao POST público
// /backend/v1/mentorias/{id}/interesse (servidor dedupe por e-mail + anti-spam
// por IP). Logado o fluxo não passa por aqui: o POST é direto, sem modal.
import { useEffect, useRef, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { registrarInteresse } from '@/services/mentorship-interesse'

interface Props {
  mentorshipId: string
  mentorshipTitle: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSent: () => void
}

export function InteresseModal({
  mentorshipId,
  mentorshipTitle,
  open,
  onOpenChange,
  onSent,
}: Props) {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const tituloRef = useRef<HTMLHeadingElement>(null)

  // Foco vai para o primeiro campo ao abrir; Escape/volta de foco são do Dialog.
  useEffect(() => {
    if (open) {
      setErro('')
      const t = setTimeout(() => tituloRef.current?.focus(), 50)
      return () => clearTimeout(t)
    }
  }, [open])

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (enviando) return
    setErro('')
    setEnviando(true)
    try {
      await registrarInteresse(mentorshipId, {
        name: nome.trim(),
        email: email.trim(),
        whatsapp: whatsapp.trim() || undefined,
      })
      onOpenChange(false)
      onSent()
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro inesperado. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle tabIndex={-1} ref={tituloRef} className="outline-none">
            Tenho interesse nesta mentoria
          </DialogTitle>
          <DialogDescription>
            Deixe seus dados e avisaremos você assim que abrirem novas datas da mentoria{' '}
            <span className="font-semibold">{mentorshipTitle}</span>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="interesse-nome">Nome *</Label>
            <Input
              id="interesse-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              required
              maxLength={200}
              autoComplete="name"
              placeholder="Seu nome"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="interesse-email">E-mail *</Label>
            <Input
              id="interesse-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              maxLength={200}
              autoComplete="email"
              inputMode="email"
              placeholder="voce@email.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="interesse-whatsapp">
              WhatsApp <span className="text-muted-foreground font-normal">(opcional)</span>
            </Label>
            <Input
              id="interesse-whatsapp"
              type="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              maxLength={30}
              autoComplete="tel"
              inputMode="tel"
              placeholder="(11) 99999-9999"
            />
          </div>
          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <Button
            type="submit"
            disabled={enviando || !nome.trim() || !email.trim()}
            className="w-full rounded-full bg-yellow-400 hover:bg-yellow-400/90 text-yellow-950 font-bold"
          >
            {enviando ? 'Enviando…' : 'Quero ser avisado'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
