// Seções da página /assinar (benefícios, autor, FAQ, bloco de preço e CTA fixo no mobile).
// Textos em português; preços chegam por props (vêm do plano Prata no banco).
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'

// Anton só tem peso 400: peso nativo, sem síntese de negrito (letras grudadas)
// e com letter-spacing levemente positivo.
const ANTON = {
  fontFamily: "'Anton', Impact, sans-serif",
  fontWeight: 400,
  fontSynthesis: 'none',
  letterSpacing: '0.015em',
} as const

const BENEFICIOS = [
  'Todas as edições da Revista Digital',
  'Cursos',
  'Aulas ao vivo',
  'Todos os simulados',
  'Documentário Original Educação SST',
  'Desconto exclusivo em mentorias',
]

const PERGUNTAS = [
  {
    pergunta: 'Como acesso depois de assinar?',
    resposta: 'Pelo Hub do aluno, na hora: basta entrar com o seu e-mail e a senha cadastrada.',
  },
  {
    pergunta: 'Quais as formas de pagamento?',
    resposta: 'Cartão de crédito em até 12x sem juros ou Pix à vista.',
  },
  {
    pergunta: 'A assinatura é anual?',
    resposta: 'Sim, são 12 meses de acesso a partir da confirmação do pagamento.',
  },
  {
    pergunta: 'Tenho acesso às edições antigas?',
    resposta: 'Sim, todas as edições da Revista Educação SST ficam disponíveis para você.',
  },
]

const BOTAO_AMARELO =
  'bg-[#F7B52C] text-[#0E1A33] hover:bg-[#e0a424] font-bold uppercase tracking-wide'

export function AssinarPriceBlock({
  id,
  parcela,
  pixAVista,
  onAssinar,
  disabled,
  variant = 'claro',
}: {
  id?: string
  parcela: string
  pixAVista: string
  onAssinar: () => void
  disabled?: boolean
  variant?: 'escuro' | 'claro'
}) {
  const escuro = variant === 'escuro'
  return (
    <div id={id} className="flex flex-col items-center text-center">
      <p
        className={`text-4xl leading-none md:text-5xl ${escuro ? 'text-white' : 'text-[#0E1A33]'}`}
        style={ANTON}
      >
        12x de {parcela}
      </p>
      <p className={`mt-2 text-base ${escuro ? 'text-white/85' : 'text-[#0E1A33]/80'}`}>
        ou {pixAVista} à vista no Pix
      </p>
      <Button
        type="button"
        size="lg"
        onClick={onAssinar}
        disabled={disabled}
        className={`mt-6 h-14 w-full rounded-full text-base ${BOTAO_AMARELO}`}
      >
        Assinar agora
      </Button>
    </div>
  )
}

export function AssinarBeneficios() {
  return (
    <section aria-labelledby="assinar-beneficios" className="px-6 py-14 md:py-20">
      <div className="mx-auto max-w-[1100px]">
        <h2
          id="assinar-beneficios"
          className="text-center text-3xl uppercase text-[#0E1A33] md:text-4xl"
          style={ANTON}
        >
          O que você recebe
        </h2>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFICIOS.map((item) => (
            <li
              key={item}
              className="flex items-center gap-3 rounded-2xl border border-[#0E1A33]/10 bg-white p-5 shadow-[0_8px_24px_rgba(14,26,51,0.06)]"
            >
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#12B865] text-white"
              >
                <Check className="h-5 w-5" />
              </span>
              <span className="text-base font-semibold text-[#0E1A33]">{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function AssinarQuemFaz() {
  return (
    <section
      aria-labelledby="assinar-quem-faz"
      className="bg-[#0E1A33] px-6 py-14 text-white md:py-20"
    >
      <div className="mx-auto max-w-[720px]">
        <h2
          id="assinar-quem-faz"
          className="text-center text-3xl uppercase md:text-4xl"
          style={ANTON}
        >
          Quem faz
        </h2>
        <div className="mt-8 flex flex-col items-center gap-5 rounded-3xl border border-white/10 bg-white/5 p-6 text-center sm:flex-row sm:text-left md:p-8">
          <span
            aria-hidden="true"
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#F7B52C] text-2xl font-bold text-[#0E1A33]"
            style={ANTON}
          >
            MC
          </span>
          <div>
            <p className="text-xl font-bold">Mateus de Carvalho</p>
            <p className="mt-2 text-base leading-relaxed text-white/85">
              Técnico em Segurança do Trabalho, mestre em Educação, mais de 20 anos na área e mais
              de 200 técnicos formados; editor da Revista Educação SST.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

export function AssinarFaq() {
  return (
    <section aria-labelledby="assinar-faq" className="px-6 py-14 md:py-20">
      <div className="mx-auto max-w-[760px]">
        <h2
          id="assinar-faq"
          className="text-center text-3xl uppercase text-[#0E1A33] md:text-4xl"
          style={ANTON}
        >
          Perguntas frequentes
        </h2>
        <Accordion type="single" collapsible className="mt-8">
          {PERGUNTAS.map((item, i) => (
            <AccordionItem key={item.pergunta} value={`faq-${i}`} className="border-[#0E1A33]/15">
              <AccordionTrigger className="text-left text-base font-semibold text-[#0E1A33]">
                {item.pergunta}
              </AccordionTrigger>
              <AccordionContent className="text-base text-[#0E1A33]/80">
                {item.resposta}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  )
}

export function AssinarStickyCta({
  onAssinar,
  disabled,
}: {
  onAssinar: () => void
  disabled?: boolean
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0E1A33] p-3 md:hidden">
      <Button
        type="button"
        size="lg"
        onClick={onAssinar}
        disabled={disabled}
        className={`h-12 w-full rounded-full text-base ${BOTAO_AMARELO}`}
      >
        Assinar agora
      </Button>
    </div>
  )
}
