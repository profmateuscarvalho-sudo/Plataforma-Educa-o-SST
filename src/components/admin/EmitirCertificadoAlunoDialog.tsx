// Dialog "Emitir certificado para aluno" (admin, rodada 2).
// Passo 1: curso → GET /backend/v1/admin/certificados/alunos?course=
// Passo 2: aluno → nome editável, CPF mascarado, observação, e quando o
// aluno não está apto, checkbox "Emitir mesmo assim". Emite via POST
// /backend/v1/admin/certificados/emitir; erros do servidor em toast.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClientResponseError } from 'pocketbase'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AlertTriangle, ExternalLink, Loader2, Search, User } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/form-errors'
import { formatCpf, sanitizeCpf, validateCpf } from '@/lib/cpf'
import {
  emitirCertificadoAdmin,
  getAlunosCertificado,
  getCursosSimples,
  type AlunoCertificadoItem,
} from '@/services/admin-certificates'

interface EmitirAlunoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** recarrega a lista de certificados emitidos após emitir */
  onEmitido: () => void
}

type Etapa = 'curso' | 'aluno'

export function EmitirAlunoDialog({ open, onOpenChange, onEmitido }: EmitirAlunoDialogProps) {
  const { toast } = useToast()

  const [cursos, setCursos] = useState<{ id: string; title: string }[]>([])
  const [loadingCursos, setLoadingCursos] = useState(false)
  const [cursoId, setCursoId] = useState('')

  const [alunos, setAlunos] = useState<AlunoCertificadoItem[]>([])
  const [loadingAlunos, setLoadingAlunos] = useState(false)
  const [erroAlunos, setErroAlunos] = useState('')
  const [busca, setBusca] = useState('')

  // Busca de aluno fora da lista (comprou o curso, mas não marcou aula nenhuma)
  const [mostrarBuscaEmail, setMostrarBuscaEmail] = useState(false)
  const [emailBusca, setEmailBusca] = useState('')
  const [buscandoEmail, setBuscandoEmail] = useState(false)
  const [erroEmail, setErroEmail] = useState('')
  const [alunoPorEmail, setAlunoPorEmail] = useState<AlunoCertificadoItem | null>(null)

  const [etapa, setEtapa] = useState<Etapa>('curso')
  const [alunoSel, setAlunoSel] = useState<AlunoCertificadoItem | null>(null)
  const [nome, setNome] = useState('')
  const [cpf, setCpf] = useState('')
  const [observacao, setObservacao] = useState('')
  const [forcar, setForcar] = useState(false)
  const [saving, setSaving] = useState(false)

  // Reset completo ao abrir o dialog
  useEffect(() => {
    if (!open) return
    setCursoId('')
    setAlunos([])
    setBusca('')
    setEtapa('curso')
    setAlunoSel(null)
    setNome('')
    setCpf('')
    setObservacao('')
    setForcar(false)
    setErroAlunos('')
    setMostrarBuscaEmail(false)
    setEmailBusca('')
    setBuscandoEmail(false)
    setErroEmail('')
    setAlunoPorEmail(null)
    setLoadingCursos(true)
    getCursosSimples()
      .then(setCursos)
      .catch((err) => {
        toast({
          title: 'Erro ao carregar cursos',
          description: getErrorMessage(err),
          variant: 'destructive',
        })
      })
      .finally(() => setLoadingCursos(false))
  }, [open, toast])

  // Carrega a lista de alunos ao escolher o curso
  useEffect(() => {
    if (!open || !cursoId) return
    let vivo = true
    setLoadingAlunos(true)
    setErroAlunos('')
    getAlunosCertificado(cursoId)
      .then((res) => {
        if (vivo) setAlunos(res)
      })
      .catch((err) => {
        if (vivo) {
          setErroAlunos(getErrorMessage(err))
          setAlunos([])
        }
      })
      .finally(() => {
        if (vivo) setLoadingAlunos(false)
      })
    return () => {
      vivo = false
    }
  }, [open, cursoId])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return alunos
    return alunos.filter(
      (a) => a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q),
    )
  }, [alunos, busca])

  function escolherAluno(a: AlunoCertificadoItem) {
    setAlunoSel(a)
    setNome(a.name || '')
    setCpf('')
    setObservacao('')
    setForcar(false)
    setEtapa('aluno')
  }

  function voltar() {
    setEtapa('curso')
    setAlunoSel(null)
  }

  /** Busca o aluno pelo e-mail (mesmo sem NENHUMA aula concluída). */
  async function buscarPorEmail() {
    if (!cursoId || buscandoEmail) return
    const email = emailBusca.trim()
    if (!email) return
    setBuscandoEmail(true)
    setErroEmail('')
    try {
      const res = await getAlunosCertificado(cursoId, email)
      if (res.length === 0) {
        setAlunoPorEmail(null)
        setErroEmail('Nenhum usuário com esse e-mail')
        return
      }
      setAlunoPorEmail(res[0])
    } catch (err) {
      setAlunoPorEmail(null)
      if (err instanceof ClientResponseError && err.status === 404) {
        setErroEmail('Nenhum usuário com esse e-mail')
      } else {
        setErroEmail(getErrorMessage(err) || 'Não foi possível buscar o aluno. Tente novamente.')
      }
    } finally {
      setBuscandoEmail(false)
    }
  }

  async function emitir() {
    if (!alunoSel || !cursoId) return
    const nomeFinal = nome.trim()
    if (nomeFinal.split(/\s+/).filter(Boolean).length < 2) {
      toast({
        title: 'Nome incompleto',
        description: 'Informe o nome completo (pelo menos duas palavras).',
        variant: 'destructive',
      })
      return
    }
    const cpfCheck = validateCpf(cpf)
    if (!cpfCheck.valid) {
      toast({
        title: 'CPF inválido',
        description: cpfCheck.error || 'Verifique os números e tente novamente.',
        variant: 'destructive',
      })
      return
    }
    setSaving(true)
    try {
      const res = await emitirCertificadoAdmin({
        user_id: alunoSel.user_id,
        course_id: cursoId,
        student_name: nomeFinal,
        cpf: formatCpf(cpf),
        forcar,
        observacao: observacao.trim(),
      })
      toast({
        title: res.ja_emitido ? 'Este aluno já tinha certificado' : 'Certificado emitido',
        description: res.ja_emitido
          ? undefined
          : 'Certificado emitido e enviado por e-mail ao aluno',
      })
      onOpenChange(false)
      onEmitido()
      if (res.certificado_id) {
        window.open(`/plataforma/certificados/${res.certificado_id}`, '_blank', 'noopener')
      }
    } catch (err) {
      toast({
        title: 'Erro ao emitir certificado',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const cpfOk = sanitizeCpf(cpf).length === 11
  const podeEmitir = !saving && nome.trim() && cpfOk && (alunoSel?.apto || forcar)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg rounded-2xl">
        <div className="max-h-[75dvh] overflow-y-auto pr-1">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">
              {etapa === 'curso' ? 'Emitir certificado para aluno' : 'Dados do certificado'}
            </DialogTitle>
            <DialogDescription>
              {etapa === 'curso'
                ? 'Escolha o curso para ver os alunos com progresso nele.'
                : `Emitindo para ${alunoSel?.name || 'aluno'} · ${alunoSel?.email || ''}`}
            </DialogDescription>
          </DialogHeader>

          {etapa === 'curso' ? (
            <div className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label htmlFor="emitir-curso">Curso</Label>
                <Select
                  value={cursoId}
                  onValueChange={(v) => {
                    setCursoId(v)
                    setBusca('')
                    setMostrarBuscaEmail(false)
                    setEmailBusca('')
                    setErroEmail('')
                    setAlunoPorEmail(null)
                  }}
                >
                  <SelectTrigger id="emitir-curso">
                    <SelectValue
                      placeholder={loadingCursos ? 'Carregando cursos…' : 'Selecione o curso'}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {cursos.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {cursoId && (
                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar por nome ou e-mail"
                    aria-label="Buscar aluno por nome ou e-mail"
                    className="pl-9"
                  />
                </div>
              )}

              {!cursoId ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Selecione um curso para listar os alunos.
                </p>
              ) : loadingAlunos ? (
                <div className="flex justify-center py-8">
                  <Loader2
                    className="h-5 w-5 animate-spin text-muted-foreground"
                    aria-label="Carregando alunos"
                  />
                </div>
              ) : erroAlunos ? (
                <p role="alert" className="py-4 text-center text-sm text-destructive">
                  {erroAlunos}
                </p>
              ) : filtrados.length === 0 && !alunoPorEmail ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Nenhum aluno com aulas concluídas neste curso.
                </p>
              ) : (
                <ul className="divide-y rounded-xl border border-[#E4DED1]">
                  {filtrados.map((a) => (
                    <li key={a.user_id}>
                      <button
                        type="button"
                        onClick={() => escolherAluno(a)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-accent/5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F1E8]">
                            <User className="h-4 w-4 text-[#5F5A4F]" aria-hidden />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{a.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {a.email}
                            </span>
                            <span className="block text-xs text-muted-foreground mt-0.5">
                              Aulas {a.aulas_concluidas}/{a.aulas_total} · Avaliações{' '}
                              {a.avaliacoes_feitas}/{a.avaliacoes_total}
                            </span>
                          </span>
                        </span>
                        {a.certificado ? (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-sky-300 bg-sky-100 text-sky-800"
                          >
                            Já tem certificado
                          </Badge>
                        ) : a.apto ? (
                          <Badge className="shrink-0 bg-emerald-500 text-white border-transparent hover:bg-emerald-600">
                            Apto
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-amber-300 bg-amber-100 text-amber-800"
                          >
                            Não concluiu
                          </Badge>
                        )}
                      </button>
                    </li>
                  ))}
                  {alunoPorEmail && (
                    <li key={alunoPorEmail.user_id}>
                      <button
                        type="button"
                        onClick={() => escolherAluno(alunoPorEmail)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-accent/5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F1E8]">
                            <User className="h-4 w-4 text-[#5F5A4F]" aria-hidden />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              {alunoPorEmail.name}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {alunoPorEmail.email}
                            </span>
                            <span className="block text-xs text-muted-foreground mt-0.5">
                              Aulas {alunoPorEmail.aulas_concluidas}/{alunoPorEmail.aulas_total} ·
                              Avaliações {alunoPorEmail.avaliacoes_feitas}/
                              {alunoPorEmail.avaliacoes_total}
                            </span>
                          </span>
                        </span>
                        {alunoPorEmail.certificado ? (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-sky-300 bg-sky-100 text-sky-800"
                          >
                            Já tem certificado
                          </Badge>
                        ) : alunoPorEmail.apto ? (
                          <Badge className="shrink-0 bg-emerald-500 text-white border-transparent hover:bg-emerald-600">
                            Apto
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-amber-300 bg-amber-100 text-amber-800"
                          >
                            Não concluiu
                          </Badge>
                        )}
                      </button>
                    </li>
                  )}
                </ul>
              )}

              {/* Aluno que comprou mas não marcou aula nenhuma não entra na lista padrão */}
              {cursoId && !loadingAlunos && (
                <div className="space-y-2">
                  {!mostrarBuscaEmail ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMostrarBuscaEmail(true)
                        setErroEmail('')
                      }}
                      className="text-sm font-medium text-primary underline underline-offset-2 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      Aluno não está na lista? Buscar por e-mail
                    </button>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        buscarPorEmail()
                      }}
                      className="rounded-xl border border-[#E4DED1] bg-[#FAF8F2] p-3"
                    >
                      <Label htmlFor="buscar-email" className="text-xs">
                        E-mail do aluno
                      </Label>
                      <div className="mt-1.5 flex gap-2">
                        <Input
                          id="buscar-email"
                          type="email"
                          value={emailBusca}
                          onChange={(e) => {
                            setEmailBusca(e.target.value)
                            setErroEmail('')
                          }}
                          placeholder="aluno@email.com"
                          autoComplete="off"
                          className="bg-white"
                        />
                        <Button
                          type="submit"
                          variant="outline"
                          disabled={buscandoEmail || !emailBusca.trim()}
                          className="min-h-[44px] shrink-0"
                        >
                          {buscandoEmail ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                          ) : (
                            'Buscar'
                          )}
                        </Button>
                      </div>
                      {erroEmail && (
                        <p role="alert" className="mt-2 text-sm text-amber-800">
                          {erroEmail}
                        </p>
                      )}
                    </form>
                  )}
                </div>
              )}

              {alunoSel?.certificado && (
                <Link
                  to={`/plataforma/certificados/${alunoSel.certificado.id}`}
                  className="inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2"
                >
                  Ver certificado existente
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </Link>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                emitir()
              }}
              className="space-y-4 pt-2"
              noValidate
            >
              <div className="space-y-2">
                <Label htmlFor="emitir-nome">Nome completo no certificado</Label>
                <Input
                  id="emitir-nome"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  autoComplete="off"
                  maxLength={200}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="emitir-cpf">CPF</Label>
                <Input
                  id="emitir-cpf"
                  value={cpf}
                  onChange={(e) => setCpf(formatCpf(e.target.value))}
                  onBlur={() => setCpf((v) => formatCpf(v))}
                  placeholder="000.000.000-00"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="emitir-obs">Observação (opcional)</Label>
                <Input
                  id="emitir-obs"
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  placeholder="Ex.: emissão solicitada pela empresa"
                  autoComplete="off"
                  maxLength={500}
                />
              </div>

              {!alunoSel?.apto && alunoSel && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    Este aluno ainda não concluiu tudo: Aulas {alunoSel.aulas_concluidas}/
                    {alunoSel.aulas_total} · Avaliações {alunoSel.avaliacoes_feitas}/
                    {alunoSel.avaliacoes_total}
                  </p>
                  <label
                    htmlFor="emitir-forcar"
                    className="mt-2 flex items-center gap-2 font-normal"
                  >
                    <Checkbox
                      id="emitir-forcar"
                      checked={forcar}
                      onCheckedChange={(c) => setForcar(c === true)}
                    />
                    Emitir mesmo assim (o aluno não concluiu tudo)
                  </label>
                </div>
              )}

              <DialogFooter className="flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={voltar}
                  disabled={saving}
                  className="min-h-[44px] w-full sm:w-auto"
                >
                  Voltar
                </Button>
                <Button
                  type="submit"
                  disabled={!podeEmitir}
                  className="min-h-[44px] w-full sm:w-auto bg-[#E8792B] hover:bg-[#E8792B]/90 text-white"
                >
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                  Emitir certificado
                </Button>
              </DialogFooter>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
