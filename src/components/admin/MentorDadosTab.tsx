import { useEffect, useRef, useState } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { extrairMensagemErro } from '@/services/mentorias-admin'
import { validarMentorNovo, type ErrosMentor } from '@/lib/mentor-validation'
import type { Mentor } from '@/types'

// ---------------------------------------------------------------------------
// ABA "MENTOR" da tela única Mentores — dados pessoais do mentor (mentors).
// O e-mail é o mesmo usado para liberar /plataforma/agenda-mentor (a área do
// mentor casa o usuário logado com mentors.email).
// Sem `mentor` (null) o formulário é de criação: aba em branco com "Criar mentor".
// ---------------------------------------------------------------------------

export interface NovoMentorDados {
  name: string
  mini_cv: string
  topics: string
  email: string
  photo: File | null
}

interface Props {
  mentor?: Mentor | null
  mentoresExistentes?: Mentor[]
  onSalvar?: (dados: Partial<Mentor>) => Promise<void>
  onCriar?: (dados: NovoMentorDados) => Promise<void>
}

export default function MentorDadosTab({
  mentor = null,
  mentoresExistentes = [],
  onSalvar,
  onCriar,
}: Props) {
  const criando = !mentor
  const { toast } = useToast()
  const [name, setName] = useState(mentor?.name || '')
  const [miniCv, setMiniCv] = useState(mentor?.mini_cv || '')
  const [topics, setTopics] = useState(mentor?.topics || '')
  const [email, setEmail] = useState(mentor?.email || '')
  const [fotoNova, setFotoNova] = useState<File | null>(null)
  const [erros, setErros] = useState<ErrosMentor>({})
  const inputFoto = useRef<HTMLInputElement>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    setName(mentor?.name || '')
    setMiniCv(mentor?.mini_cv || '')
    setTopics(mentor?.topics || '')
    setEmail(mentor?.email || '')
    setErros({})
  }, [mentor])

  async function salvar() {
    if (criando) return criarNovo()
    if (!mentor || !onSalvar) return
    setSalvando(true)
    try {
      await onSalvar({ name, mini_cv: miniCv, topics, email })
      toast({ title: 'Dados do mentor salvos' })
    } catch (err) {
      toast({
        title: 'Erro ao salvar',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  async function criarNovo() {
    const novosErros = validarMentorNovo({ name, email }, mentoresExistentes)
    setErros(novosErros)
    if (Object.keys(novosErros).length > 0 || !onCriar) return
    setSalvando(true)
    try {
      await onCriar({ name, mini_cv: miniCv, topics, email, photo: fotoNova })
    } catch (err) {
      toast({
        title: 'Erro ao criar mentor',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
      setSalvando(false)
    }
  }

  async function subirFoto(file: File) {
    if (!mentor) {
      setFotoNova(file)
      return
    }
    try {
      const fd = new FormData()
      fd.append('photo', file)
      await pb.collection('mentors').update(mentor.id, fd)
      toast({ title: 'Foto atualizada' })
      if (onSalvar) await onSalvar({})
    } catch (err) {
      toast({
        title: 'Erro ao enviar foto',
        description: extrairMensagemErro(err),
        variant: 'destructive',
      })
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Dados do mentor</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-4">
          <Avatar className="h-16 w-16">
            {mentor?.photo ? (
              <AvatarImage
                src={pb.files.getURL(mentor, mentor.photo, { thumb: '200x200' })}
                alt={mentor.name}
              />
            ) : null}
            <AvatarFallback>
              {(name || mentor?.name || 'M').slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="space-y-1.5">
            <Label htmlFor="mentor-foto">Foto</Label>
            <Input
              ref={inputFoto}
              id="mentor-foto"
              type="file"
              accept="image/*"
              className="w-64"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) subirFoto(f)
              }}
            />
            {criando && fotoNova && (
              <p className="text-xs text-muted-foreground">Foto selecionada: {fotoNova.name}</p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mentor-nome">Nome</Label>
          <Input
            id="mentor-nome"
            value={name}
            required={criando}
            aria-invalid={!!erros.name}
            aria-describedby={erros.name ? 'mentor-nome-erro' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {erros.name && (
            <p id="mentor-nome-erro" className="text-sm text-destructive">
              {erros.name}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mentor-email">E-mail de acesso (área do mentor)</Label>
          <Input
            id="mentor-email"
            type="email"
            autoComplete="off"
            value={email}
            required={criando}
            aria-invalid={!!erros.email}
            aria-describedby={
              erros.email ? 'mentor-email-erro mentor-email-ajuda' : 'mentor-email-ajuda'
            }
            onChange={(e) => setEmail(e.target.value)}
          />
          {erros.email && (
            <p id="mentor-email-erro" className="text-sm text-destructive">
              {erros.email}
            </p>
          )}
          <p id="mentor-email-ajuda" className="text-xs text-muted-foreground">
            O mentor acessa /plataforma/agenda-mentor com uma conta cujo e-mail seja igual a este.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mentor-topics">Temas / especialidades</Label>
          <Input
            id="mentor-topics"
            value={topics}
            onChange={(e) => setTopics(e.target.value)}
            placeholder="Cultura de Segurança"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mentor-minicv">Minibio</Label>
          <Textarea
            id="mentor-minicv"
            value={miniCv}
            onChange={(e) => setMiniCv(e.target.value)}
            rows={5}
          />
        </div>

        <Button onClick={salvar} disabled={salvando}>
          {criando
            ? salvando
              ? 'Criando…'
              : 'Criar mentor'
            : salvando
              ? 'Salvando…'
              : 'Salvar dados do mentor'}
        </Button>
      </CardContent>
    </Card>
  )
}
