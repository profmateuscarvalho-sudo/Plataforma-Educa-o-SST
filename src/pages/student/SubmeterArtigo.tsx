// /plataforma/submeter-artigo — envio de artigo pelo Hub (3 partes: Regras,
// Formulário, Meus envios). Visual do Hub/Caderno: fundo #F6F3EC, Playfair
// (font-serif) / Inter, pílula "← Hub". Só frontend: grava em articles/authors
// via src/services/submeter-artigo.ts (backend já preparado, v0.0.531).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, FileText, ImagePlus, Loader2, Trash2, X } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import {
  TEMAS_ARTIGO,
  STATUS_ARTIGO_LABEL,
  MAX_RESUMO,
  MAX_MINICURRICULO,
  MAX_IMAGENS,
  listarMeusArtigos,
  buscarMeuAuthor,
  enviarArtigo,
  validarArquivoArtigo,
  validarImagem,
  type MeuArtigo,
  type TemaArtigo,
  type FotoLegenda,
} from '@/services/submeter-artigo'

const REGRAS = [
  'Tema ligado à saúde e segurança do trabalho.',
  'Texto original e inédito, de sua autoria.',
  'Até 12.000 caracteres com espaços (cerca de 4 páginas em fonte 12, espaçamento 1,5). Confira no Word em Revisão > Contar palavras.',
  'Arquivo em Word (.docx) ou PDF, até 10 MB.',
  'Cite as fontes. Linguagem clara, para o profissional de SST.',
  'Imagens: até 5, JPG ou PNG, com pelo menos 1500 px de largura, legenda e crédito. Só imagens suas ou com autorização; não use fotos que identifiquem trabalhadores sem autorização.',
  'Foto do autor: rosto, boa resolução, fundo neutro.',
  'A colaboração não é remunerada; o autor recebe o crédito da publicação. O envio não garante publicação e a equipe pode pedir ajustes.',
]

const ACEITES = [
  'Declaro que o texto é original, de minha autoria, e não viola direitos de terceiros.',
  'Autorizo a Educação SST a publicar o artigo, sem remuneração, na Revista Educação SST (impressa e digital), na plataforma e em suas redes, com o devido crédito, podendo revisar ortografia, título e tamanho sem alterar o sentido. Os direitos autorais continuam meus.',
  'Declaro que tenho direito de uso das imagens enviadas e autorização das pessoas que aparecem nelas.',
  'Concordo com o uso dos meus dados para a análise e publicação do artigo, conforme a LGPD.',
]

const ufDaCidade = (cidade?: string) => {
  // authors.city guarda "Cidade - UF" ou "Cidade"; mostra como veio.
  return (cidade || '').trim()
}

function formatarData(iso?: string) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  } catch {
    return '—'
  }
}

function BadgeStatus({ status }: { status?: string }) {
  const rotulo = STATUS_ARTIGO_LABEL[status || 'submitted'] || status || 'Enviado'
  const cor =
    status === 'approved'
      ? 'bg-[#E3F1E8] text-[#1F5135]'
      : status === 'rejected'
        ? 'bg-[#F6E6E1] text-[#7A2E1D]'
        : 'bg-[#FFF4D6] text-[#6B531A]'
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${cor}`}
    >
      {rotulo}
    </span>
  )
}

interface ImagemItem {
  file: File
  legenda: string
  credito: string
}

export default function SubmeterArtigo() {
  const navigate = useNavigate()
  const user = pb.authStore.record as any
  const userId = user?.id as string | undefined

  // ----- dados do autor (somente leitura) + campos editáveis
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [cidade, setCidade] = useState('')
  const [roleTitle, setRoleTitle] = useState('')
  const [minicurriculo, setMinicurriculo] = useState('')
  const [social, setSocial] = useState('')
  const [fotoAutor, setFotoAutor] = useState<File | null>(null)
  const [fotoAutorUrl, setFotoAutorUrl] = useState<string | null>(null)

  // ----- dados do artigo
  const [titulo, setTitulo] = useState('')
  const [tema, setTema] = useState<TemaArtigo | ''>('')
  const [temaOutro, setTemaOutro] = useState('')
  const [resumo, setResumo] = useState('')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [imagens, setImagens] = useState<ImagemItem[]>([])
  const [aceites, setAceites] = useState<boolean[]>([false, false, false, false])

  // ----- fluxo
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregandoMeus, setCarregandoMeus] = useState(true)
  const [meusArtigos, setMeusArtigos] = useState<MeuArtigo[]>([])
  const topRef = useRef<HTMLDivElement>(null)

  const carregarMeus = useCallback(async () => {
    if (!userId) return
    setCarregandoMeus(true)
    try {
      const artigos = await listarMeusArtigos(userId)
      setMeusArtigos(artigos)
    } catch {
      // lista vazia em caso de erro de rede — não bloqueia o formulário
      setMeusArtigos([])
    } finally {
      setCarregandoMeus(false)
    }
  }, [userId])

  useEffect(() => {
    let vivo = true
    async function carregar() {
      if (!userId) return
      setNome(user?.name || '')
      setEmail(user?.email || '')
      try {
        const author = await buscarMeuAuthor(userId)
        if (author && vivo) {
          const a = author as any
          setWhatsapp(a.phone || '')
          setCidade(a.city || '')
          setRoleTitle(a.role_title || '')
          setMinicurriculo(a.bio || '')
          setSocial(a.social || '')
          const photos: string[] = a.photos || []
          if (photos.length > 0) {
            setFotoAutorUrl(pb.files.getUrl(author, photos[0]))
          }
        }
      } catch {
        // sem author ainda — campos ficam vazios
      }
    }
    carregar()
    return () => {
      vivo = false
    }
  }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    carregarMeus()
  }, [carregarMeus])

  const podeEnviar = useMemo(() => {
    if (enviando) return false
    if (!titulo.trim() || !tema) return false
    if (tema === 'Outro' && !temaOutro.trim()) return false
    if (!arquivo) return false
    if (!fotoAutor && !fotoAutorUrl) return false
    if (resumo.length > MAX_RESUMO) return false
    if (minicurriculo.length > MAX_MINICURRICULO) return false
    return aceites.every(Boolean)
  }, [
    enviando,
    titulo,
    tema,
    temaOutro,
    arquivo,
    fotoAutor,
    fotoAutorUrl,
    resumo,
    minicurriculo,
    aceites,
  ])

  async function aoEnviar() {
    if (!userId || !arquivo) return
    setErro(null)
    if (tema === 'Outro' && !temaOutro.trim()) {
      setErro('Diga qual é o tema em "Qual?".')
      return
    }
    const erroArquivo = validarArquivoArtigo(arquivo)
    if (erroArquivo) {
      setErro(erroArquivo)
      return
    }
    for (const img of imagens) {
      const erroImg = validarImagem(img.file)
      if (erroImg) {
        setErro(`Imagem "${img.file.name}": ${erroImg}`)
        return
      }
    }
    if (aceites.some((a) => !a)) {
      setErro('Confirme as quatro caixas de aceitação.')
      return
    }

    setEnviando(true)
    try {
      await enviarArtigo(userId, {
        whatsapp,
        cidade,
        roleTitle,
        minicurriculo,
        social,
        fotoAutor: fotoAutor ?? null,
        titulo: titulo.trim(),
        tema: tema as TemaArtigo,
        temaOutro: temaOutro.trim(),
        resumo: resumo.trim(),
        arquivo,
        imagens: imagens.map((i) => i.file),
        legendas: imagens.map((i) => ({
          legenda: i.legenda,
          credito: i.credito,
        })),
      })
      setEnviado(true)
      setTitulo('')
      setTema('')
      setTemaOutro('')
      setResumo('')
      setArquivo(null)
      setImagens([])
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      await carregarMeus()
    } catch (e: any) {
      setErro(
        e?.message
          ? `Não foi possível enviar: ${e.message}`
          : 'Não foi possível enviar o artigo. Tente novamente.',
      )
    } finally {
      setEnviando(false)
    }
  }

  if (!userId) {
    return (
      <div className="min-h-dvh bg-[#F6F3EC]">
        <div className="mx-auto max-w-2xl px-4 py-20 text-center">
          <p className="font-serif text-2xl font-bold text-[#1C1B18]">
            Faça login para enviar seu artigo
          </p>
          <p className="mt-2 text-[15px] text-[#5C574C]">
            A submissão é exclusiva para leitores cadastrados.
          </p>
          <Button
            className="mt-6 bg-[#1C1B18] text-white hover:bg-[#3A3830]"
            onClick={() => navigate('/login?redirect=/plataforma/submeter-artigo')}
          >
            Entrar
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-[#F6F3EC]" ref={topRef}>
      <div className="mx-auto w-full max-w-4xl px-4 pb-20 pt-6 sm:px-6">
        {/* pílula "← Hub" */}
        <div className="mb-6">
          <Link
            to="/plataforma"
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E6E0D2] bg-white px-4 text-sm font-semibold text-[#1C1B18] transition-colors hover:bg-[#EFEAE0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18] focus-visible:ring-offset-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Hub
          </Link>
        </div>

        {/* Confirmação */}
        {enviado && (
          <div
            role="status"
            className="mb-6 rounded-[16px] border border-[#CDE3D3] bg-[#E3F1E8] p-5"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1F5135]">
                <Check className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <div>
                <p className="font-serif text-lg font-bold text-[#1F5135]">Recebemos seu artigo</p>
                <p className="mt-1 text-[14px] text-[#2E5643]">
                  Nossa equipe vai ler e pode pedir ajustes. Acompanhe o status aqui embaixo, em
                  "Meus envios".
                </p>
                <button
                  type="button"
                  onClick={() => setEnviado(false)}
                  className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-[#1F5135] underline underline-offset-2"
                >
                  Enviar outro artigo
                </button>
              </div>
              <button
                type="button"
                onClick={() => setEnviado(false)}
                aria-label="Fechar confirmação"
                className="ml-auto rounded-full p-1 text-[#2E5643] hover:bg-[#D2E7DB]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <h1 className="font-serif text-[30px] font-bold leading-tight text-[#1C1B18] sm:text-[34px]">
          Submeter artigo
        </h1>
        <p className="mt-1 text-[15px] text-[#5C574C]">
          Escreva para a Revista Educação SST. Envie seu texto e, se escolhido, ele será publicado
          com o seu crédito.
        </p>

        {/* ---------------- A) Regras ---------------- */}
        <section
          aria-labelledby="regras-titulo"
          className="mt-8 rounded-[18px] border border-[#E6E0D2] bg-white p-5 sm:p-6"
        >
          <h2 id="regras-titulo" className="font-serif text-[21px] font-bold text-[#1C1B18]">
            Regras para envio
          </h2>
          <ul className="mt-3 space-y-2.5">
            {REGRAS.map((regra, i) => (
              <li key={i} className="flex gap-2.5 text-[14.5px] leading-relaxed text-[#3B3830]">
                <span
                  className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#1C1B18]"
                  aria-hidden="true"
                />
                <span>{regra}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* ---------------- B) Formulário ---------------- */}
        <form
          className="mt-8 rounded-[18px] border border-[#E6E0D2] bg-white p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault()
            aoEnviar()
          }}
          noValidate
        >
          <h2 className="font-serif text-[21px] font-bold text-[#1C1B18]">Dados do autor</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="autor-nome">Nome completo</Label>
              <Input id="autor-nome" value={nome} readOnly disabled />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="autor-email">E-mail</Label>
              <Input id="autor-email" value={email} readOnly disabled />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="autor-whatsapp">WhatsApp</Label>
              <Input
                id="autor-whatsapp"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="(11) 90000-0000"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="autor-cidade">Cidade / UF</Label>
              <Input
                id="autor-cidade"
                autoComplete="off"
                placeholder="São Paulo - SP"
                value={cidade}
                onChange={(e) => setCidade(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="autor-cargo">Cargo / formação</Label>
              <Input
                id="autor-cargo"
                autoComplete="off"
                placeholder="Engenheiro de segurança do trabalho"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="autor-social">LinkedIn / Instagram</Label>
              <Input
                id="autor-social"
                type="url"
                autoComplete="off"
                placeholder="linkedin.com/in/seu-perfil"
                value={social}
                onChange={(e) => setSocial(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="autor-bio">Minicurrículo</Label>
                <span
                  className={`text-[12px] ${minicurriculo.length > MAX_MINICURRICULO ? 'font-bold text-red-600' : 'text-[#8A8478]'}`}
                >
                  {minicurriculo.length}/{MAX_MINICURRICULO}
                </span>
              </div>
              <Textarea
                id="autor-bio"
                rows={3}
                placeholder="Formação, experiência e área de atuação."
                value={minicurriculo}
                onChange={(e) => setMinicurriculo(e.target.value)}
                aria-invalid={minicurriculo.length > MAX_MINICURRICULO}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="autor-foto">
                Foto do autor <span className="text-red-600">*</span>
              </Label>
              {fotoAutorUrl && !fotoAutor && (
                <img
                  src={fotoAutorUrl}
                  alt="Foto do autor já enviada"
                  className="h-16 w-16 rounded-full border border-[#E6E0D2] object-cover"
                  width={64}
                  height={64}
                />
              )}
              <Input
                id="autor-foto"
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => setFotoAutor(e.target.files?.[0] ?? null)}
                aria-required="true"
              />
              <p className="text-[12.5px] text-[#8A8478]">
                Rosto, boa resolução, fundo neutro. JPG ou PNG.
              </p>
            </div>
          </div>

          <h2 className="mt-8 font-serif text-[21px] font-bold text-[#1C1B18]">Dados do artigo</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="artigo-titulo">
                Título <span className="text-red-600">*</span>
              </Label>
              <Input
                id="artigo-titulo"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                required
                aria-required="true"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="artigo-tema">
                Tema <span className="text-red-600">*</span>
              </Label>
              <Select value={tema} onValueChange={(v) => setTema(v as TemaArtigo)}>
                <SelectTrigger id="artigo-tema" aria-required="true">
                  <SelectValue placeholder="Selecione o tema" />
                </SelectTrigger>
                <SelectContent>
                  {TEMAS_ARTIGO.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {tema === 'Outro' && (
              <div className="grid gap-1.5">
                <Label htmlFor="artigo-tema-outro">
                  Qual? <span className="text-red-600">*</span>
                </Label>
                <Input
                  id="artigo-tema-outro"
                  value={temaOutro}
                  onChange={(e) => setTemaOutro(e.target.value)}
                  required
                  aria-required="true"
                />
              </div>
            )}
            <div className="grid gap-1.5 sm:col-span-2">
              <div className="flex items-baseline justify-between">
                <Label htmlFor="artigo-resumo">Resumo</Label>
                <span
                  className={`text-[12px] ${resumo.length > MAX_RESUMO ? 'font-bold text-red-600' : 'text-[#8A8478]'}`}
                >
                  {resumo.length}/{MAX_RESUMO}
                </span>
              </div>
              <Textarea
                id="artigo-resumo"
                rows={4}
                placeholder="Em poucas linhas, o que o leitor vai encontrar no artigo."
                value={resumo}
                onChange={(e) => setResumo(e.target.value)}
                aria-invalid={resumo.length > MAX_RESUMO}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="artigo-arquivo">
                Arquivo do artigo (Word ou PDF) <span className="text-red-600">*</span>
              </Label>
              <Input
                id="artigo-arquivo"
                type="file"
                accept=".doc,.docx,.pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
                onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
                required
                aria-required="true"
              />
              {arquivo && (
                <p className="flex items-center gap-1.5 text-[12.5px] text-[#5C574C]">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  {arquivo.name} ({(arquivo.size / 1024 / 1024).toFixed(1)} MB)
                </p>
              )}
              <p className="text-[12.5px] text-[#8A8478]">Word (.docx) ou PDF, até 10 MB.</p>
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="artigo-imagens">Imagens (até {MAX_IMAGENS}, JPG ou PNG)</Label>
              <Input
                id="artigo-imagens"
                type="file"
                accept="image/jpeg,image/png"
                multiple
                onChange={(e) => {
                  const novas = Array.from(e.target.files ?? [])
                  setImagens((antes) =>
                    [...antes, ...novas.map((f) => ({ file: f, legenda: '', credito: '' }))].slice(
                      0,
                      MAX_IMAGENS,
                    ),
                  )
                  e.target.value = ''
                }}
              />
              {imagens.length > 0 && (
                <ul className="mt-1 space-y-2">
                  {imagens.map((img, i) => (
                    <li key={i} className="rounded-[12px] border border-[#E6E0D2] bg-[#FAF8F3] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-[#1C1B18]">
                          <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{img.file.name}</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => setImagens((antes) => antes.filter((_, j) => j !== i))}
                          aria-label={`Remover imagem ${img.file.name}`}
                          className="rounded-full p-1 text-[#7A2E1D] hover:bg-[#F6E6E1]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <Input
                          aria-label={`Legenda da imagem ${img.file.name}`}
                          placeholder="Legenda"
                          value={img.legenda}
                          onChange={(e) =>
                            setImagens((antes) =>
                              antes.map((it, j) =>
                                j === i ? { ...it, legenda: e.target.value } : it,
                              ),
                            )
                          }
                        />
                        <Input
                          aria-label={`Crédito da imagem ${img.file.name}`}
                          placeholder="Crédito (autor da foto)"
                          value={img.credito}
                          onChange={(e) =>
                            setImagens((antes) =>
                              antes.map((it, j) =>
                                j === i ? { ...it, credito: e.target.value } : it,
                              ),
                            )
                          }
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* caixas de aceitação */}
          <fieldset className="mt-8">
            <legend className="text-[15px] font-bold text-[#1C1B18]">
              Aceitações obrigatórias
            </legend>
            <div className="mt-3 space-y-3">
              {ACEITES.map((texto, i) => (
                <label
                  key={i}
                  className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-[#E6E0D2] bg-[#FAF8F3] p-3 text-[13.5px] leading-relaxed text-[#3B3830] hover:bg-[#F4F0E7]"
                >
                  <Checkbox
                    checked={aceites[i]}
                    onCheckedChange={(v) =>
                      setAceites((antes) => antes.map((a, j) => (j === i ? v === true : a)))
                    }
                    aria-label={texto}
                    className="mt-0.5"
                  />
                  <span>{texto}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {erro && (
            <p role="alert" className="mt-4 text-[14px] font-semibold text-red-600">
              {erro}
            </p>
          )}

          <Button
            type="submit"
            disabled={!podeEnviar || enviando}
            className="mt-6 h-12 w-full bg-[#F2C230] text-[#1C1B18] text-[15px] font-bold hover:bg-[#E6B41F] focus-visible:ring-[#1C1B18] disabled:opacity-50"
          >
            {enviando ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Enviando…
              </>
            ) : (
              'Enviar artigo'
            )}
          </Button>
          {!podeEnviar && !enviando && (
            <p className="mt-2 text-center text-[12.5px] text-[#8A8478]">
              Preencha os campos obrigatórios e confirme as 4 caixas para liberar o botão.
            </p>
          )}
        </form>

        {/* ---------------- C) Meus envios ---------------- */}
        <section aria-labelledby="meus-envios-titulo" className="mt-8">
          <h2 id="meus-envios-titulo" className="font-serif text-[26px] font-bold text-[#1C1B18]">
            Meus envios
          </h2>
          <div className="mt-1.5 h-px w-full bg-[#E6E0D2]" aria-hidden="true" />
          {carregandoMeus ? (
            <p className="mt-4 flex items-center gap-2 text-[14px] text-[#5C574C]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Carregando…
            </p>
          ) : meusArtigos.length === 0 ? (
            <p className="mt-4 text-[14.5px] text-[#5C574C]">
              Você ainda não enviou nenhum artigo.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {meusArtigos.map((artigo) => (
                <li key={artigo.id} className="rounded-[16px] border border-[#E6E0D2] bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[15.5px] text-[#1C1B18]">{artigo.title}</p>
                      <p className="mt-0.5 text-[13px] text-[#5C574C]">
                        {artigo.theme === 'Outro' && artigo.theme_other
                          ? `Outro — ${artigo.theme_other}`
                          : artigo.theme || '—'}{' '}
                        · {formatarData(artigo.created)}
                      </p>
                    </div>
                    <BadgeStatus status={artigo.status} />
                  </div>
                  {artigo.editorial_comments && (
                    <p className="mt-2 rounded-[10px] bg-[#FAF8F3] p-2.5 text-[13px] leading-relaxed text-[#3B3830]">
                      <span className="font-semibold">Observações da equipe: </span>
                      {artigo.editorial_comments}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
