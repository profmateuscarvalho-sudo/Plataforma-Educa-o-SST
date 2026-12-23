import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, Upload, Trash2, ImageOff } from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/form-errors'
import { validateFile } from '@/lib/file-validation'
import type { Instructor } from '@/types'

interface InstructorSignatureDialogProps {
  instructor: Instructor | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

const MAX_ASSINATURA_MB = 5

/**
 * Diálogo "Assinatura" do professor (aba Professores › Cursos).
 * Grava em instructors.signature (arquivo de imagem, migração 0230) com
 * prévia; sem prévia quando o professor ainda não tem assinatura.
 */
export function InstructorSignatureDialog({
  instructor,
  open,
  onOpenChange,
  onSaved,
}: InstructorSignatureDialogProps) {
  const [novoArquivo, setNovoArquivo] = useState<File | null>(null)
  const [remover, setRemover] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erroArquivo, setErroArquivo] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setNovoArquivo(null)
      setRemover(false)
      setErroArquivo(null)
    }
  }, [open, instructor?.id])

  if (!instructor) return null

  const previewUrl = novoArquivo
    ? URL.createObjectURL(novoArquivo)
    : instructor.signature
      ? pb.files.getUrl(instructor, instructor.signature, { thumb: '600x0' })
      : null

  const handleFile = (file: File | undefined) => {
    setErroArquivo(null)
    setRemover(false)
    if (!file) {
      setNovoArquivo(null)
      return
    }
    const erro = validateFile(file, {
      maxSizeMB: MAX_ASSINATURA_MB,
      mimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
      label: 'assinatura',
    })
    if (erro) {
      setErroArquivo(erro)
      return
    }
    setNovoArquivo(file)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const payload = new FormData()
      if (novoArquivo) {
        payload.append('signature', novoArquivo)
      } else if (remover) {
        payload.append('signature', '')
      }
      await pb.collection('instructors').update(instructor.id, payload)
      toast({ title: 'Assinatura salva com sucesso' })
      onOpenChange(false)
      onSaved()
    } catch (err) {
      toast({
        title: 'Erro ao salvar assinatura',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Assinatura — {instructor.name}</DialogTitle>
          <DialogDescription>
            Imagem PNG com fundo transparente, usada na assinatura dos certificados emitidos.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Prévia */}
          <div className="rounded-xl border border-[#E4DED1] bg-[#FAF8F3] p-4 flex items-center justify-center min-h-[120px]">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`Prévia da assinatura de ${instructor.name}`}
                className="max-h-24 w-auto object-contain"
              />
            ) : (
              <div className="flex items-center gap-2 text-sm text-[#7F7869]">
                <ImageOff className="w-4 h-4" aria-hidden />
                Sem assinatura cadastrada
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="assinatura-arquivo">Nova assinatura (PNG)</Label>
            <div className="flex items-center gap-2">
              <label
                htmlFor="assinatura-arquivo"
                className="inline-flex items-center gap-2 h-10 px-4 rounded-md border border-[#E4DED1] bg-white text-sm font-medium cursor-pointer hover:bg-[#FAF8F3] transition-colors"
              >
                <Upload className="w-4 h-4" aria-hidden />
                Escolher arquivo
              </label>
              <Input
                id="assinatura-arquivo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              {(novoArquivo || instructor.signature) && !remover && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:text-red-700"
                  onClick={() => {
                    setNovoArquivo(null)
                    setRemover(true)
                  }}
                >
                  <Trash2 className="w-4 h-4 mr-1" aria-hidden />
                  Remover
                </Button>
              )}
            </div>
            {novoArquivo && <p className="text-xs text-[#7F7869] truncate">{novoArquivo.name}</p>}
            {remover && (
              <p className="text-xs text-red-600">A assinatura atual será removida ao salvar.</p>
            )}
            {erroArquivo && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {erroArquivo}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-[44px] w-full sm:w-auto"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-h-[44px] w-full sm:w-auto bg-[#173F33] hover:bg-[#173F33]/90 text-[#F4F1E8]"
            >
              {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Salvar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
