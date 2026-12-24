import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Award, Eye, ImageOff, Loader2, Search, Upload, UserPlus } from 'lucide-react'
import { EmitirAlunoDialog } from '@/components/admin/EmitirCertificadoAlunoDialog'
import { toast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/form-errors'
import { validateFile } from '@/lib/file-validation'
import pb from '@/lib/pocketbase/client'
import { useRealtime } from '@/hooks/use-realtime'
import {
  getCertificateSettings,
  getCertificatesEmitidos,
  saveCertificateSettings,
} from '@/services/admin-certificates'
import type {
  CertificateRecord,
  CertificateSettingsRecord,
} from '@/components/certificate/certificate-data'

const MAX_ASSINATURA_MB = 5

function formatarData(iso?: string) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export default function AdminCertificados() {
  // ------------------------- configuração do diretor -------------------------
  const [settingsId, setSettingsId] = useState<string | null>(null)
  const [directorName, setDirectorName] = useState('')
  const [directorTitle, setDirectorTitle] = useState('')
  const [signatureAtual, setSignatureAtual] = useState<string>('')
  const [novoArquivo, setNovoArquivo] = useState<File | null>(null)
  const [erroArquivo, setErroArquivo] = useState<string | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)

  // ----------------------------- lista emitidos -----------------------------
  const [certificados, setCertificados] = useState<CertificateRecord[]>([])
  const [busca, setBusca] = useState('')
  const [loadingLista, setLoadingLista] = useState(true)
  const [dialogEmitir, setDialogEmitir] = useState(false)

  const load = async () => {
    try {
      const settings = await getCertificateSettings()
      if (settings) {
        setSettingsId(settings.id)
        setDirectorName(settings.director_name || '')
        setDirectorTitle(settings.director_title || '')
        setSignatureAtual(settings.director_signature || '')
      }
    } catch (err) {
      console.error(err)
    }
    try {
      setCertificados(await getCertificatesEmitidos())
    } catch (err) {
      toast({
        title: 'Erro ao carregar certificados',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setLoadingLista(false)
    }
  }

  useEffect(() => {
    load()
  }, [])
  useRealtime('certificates', () => {
    load()
  })

  const previewUrl = novoArquivo
    ? URL.createObjectURL(novoArquivo)
    : signatureAtual && settingsId
      ? pb.files.getUrl(
          { id: settingsId, collectionId: 'certificate_settings' } as never,
          signatureAtual,
          { thumb: '600x0' },
        )
      : null

  const handleFile = (file: File | undefined) => {
    setErroArquivo(null)
    if (!file) {
      setNovoArquivo(null)
      return
    }
    const erro = validateFile(file, {
      maxSizeMB: MAX_ASSINATURA_MB,
      mimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
      label: 'assinatura do diretor',
    })
    if (erro) {
      setErroArquivo(erro)
      setNovoArquivo(null)
      return
    }
    setNovoArquivo(file)
  }

  const handleSaveSettings = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErroArquivo(null)
    const nome = directorName.trim()
    const cargo = directorTitle.trim()
    if (!nome || !cargo) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Informe o nome e o cargo do diretor.',
        variant: 'destructive',
      })
      return
    }
    setSavingSettings(true)
    try {
      await saveCertificateSettings({
        director_name: nome,
        director_title: cargo,
        director_signature: novoArquivo,
      })
      toast({ title: 'Configuração do diretor salva' })
      setNovoArquivo(null)
      load()
    } catch (err) {
      toast({ title: 'Erro ao salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSavingSettings(false)
    }
  }

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return certificados
    return certificados.filter(
      (c) =>
        (c.student_name || '').toLowerCase().includes(q) ||
        (c.course_title || '').toLowerCase().includes(q),
    )
  }, [certificados, busca])

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-serif font-bold text-secondary">Certificados</h2>
        <p className="text-muted-foreground mt-1">
          Configuração do diretor e certificados emitidos pelos cursos.
        </p>
      </div>

      {/* -------------------- Configuração do diretor -------------------- */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center gap-2 mb-4">
            <Award className="w-5 h-5 text-accent" aria-hidden />
            <h3 className="font-serif text-xl font-bold text-secondary">Assinatura do diretor</h3>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Nome, cargo e assinatura impressos em todos os certificados emitidos.
          </p>

          <form onSubmit={handleSaveSettings} className="grid gap-4 md:grid-cols-[1fr_240px]">
            <div className="space-y-4">
              <div>
                <Label htmlFor="director-name">Nome do diretor</Label>
                <Input
                  id="director-name"
                  value={directorName}
                  onChange={(e) => setDirectorName(e.target.value)}
                  autoComplete="off"
                  maxLength={200}
                  required
                />
              </div>
              <div>
                <Label htmlFor="director-title">Cargo</Label>
                <Input
                  id="director-title"
                  value={directorTitle}
                  onChange={(e) => setDirectorTitle(e.target.value)}
                  autoComplete="off"
                  maxLength={200}
                  required
                />
              </div>
              <div>
                <Label htmlFor="director-signature">Assinatura (PNG com fundo transparente)</Label>
                <div className="flex items-center gap-2 mt-1">
                  <label
                    htmlFor="director-signature"
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-md border border-input bg-white text-sm font-medium cursor-pointer hover:bg-accent/5 transition-colors"
                  >
                    <Upload className="w-4 h-4" aria-hidden />
                    Escolher arquivo
                  </label>
                  <Input
                    id="director-signature"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handleFile(e.target.files?.[0])}
                  />
                  {novoArquivo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => setNovoArquivo(null)}
                    >
                      Cancelar arquivo
                    </Button>
                  )}
                </div>
                {novoArquivo && (
                  <p className="text-xs text-muted-foreground mt-1 truncate">{novoArquivo.name}</p>
                )}
                {erroArquivo && (
                  <p role="alert" className="text-sm font-medium text-destructive mt-1">
                    {erroArquivo}
                  </p>
                )}
              </div>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={savingSettings}
                  className="bg-[#173F33] hover:bg-[#173F33]/90 text-[#F4F1E8]"
                >
                  {savingSettings ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Salvar configuração
                </Button>
              </div>
            </div>

            {/* Prévia da assinatura — sem prévia quando vazia */}
            <div className="rounded-xl border border-[#E4DED1] bg-[#FAF8F3] p-4 flex flex-col items-center justify-center min-h-[140px]">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Prévia da assinatura do diretor"
                  className="max-h-24 w-auto object-contain"
                />
              ) : (
                <div className="flex items-center gap-2 text-sm text-[#7F7869]">
                  <ImageOff className="w-4 h-4" aria-hidden />
                  Sem assinatura
                </div>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* ---------------------- Certificados emitidos ---------------------- */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h3 className="font-serif text-xl font-bold text-secondary">Certificados emitidos</h3>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto sm:items-center">
              <div className="relative w-full sm:w-64">
                <Search
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por aluno ou curso"
                  aria-label="Buscar por aluno ou curso"
                  className="pl-9"
                />
              </div>
              <Button
                onClick={() => setDialogEmitir(true)}
                className="w-full sm:w-auto bg-[#173F33] hover:bg-[#173F33]/90 text-[#F4F1E8]"
              >
                <UserPlus className="mr-1.5 h-4 w-4" aria-hidden />
                Emitir certificado para aluno
              </Button>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Aluno</TableHead>
                <TableHead>Curso</TableHead>
                <TableHead>Código</TableHead>
                <TableHead>Data</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingLista ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : filtrados.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    {certificados.length === 0
                      ? 'Nenhum certificado emitido ainda.'
                      : 'Nenhum certificado encontrado para a busca.'}
                  </TableCell>
                </TableRow>
              ) : (
                filtrados.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.student_name}</TableCell>
                    <TableCell className="max-w-xs truncate">{c.course_title}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-xs">
                        {c.code}
                      </Badge>
                    </TableCell>
                    <TableCell>{formatarData(c.issued_at || c.created)}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" asChild>
                        <Link to={`/plataforma/certificados/${c.id}`}>
                          <Eye className="w-4 h-4 mr-1.5" aria-hidden />
                          Ver
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <EmitirAlunoDialog open={dialogEmitir} onOpenChange={setDialogEmitir} onEmitido={load} />
    </div>
  )
}
