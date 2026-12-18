// ---------------------------------------------------------------------------
// Validação do formulário "Novo mentor" (admin · /admin/mentores).
// Nome e e-mail de acesso são obrigatórios; e-mail precisa ser válido e não
// pode repetir o de outro mentor já carregado.
// ---------------------------------------------------------------------------

export interface ErrosMentor {
  name?: string
  email?: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function emailValido(email: string): boolean {
  return EMAIL_RE.test(email.trim())
}

export function validarMentorNovo(
  dados: { name: string; email: string },
  mentoresExistentes: { id: string; email?: string }[],
): ErrosMentor {
  const erros: ErrosMentor = {}
  const nome = dados.name.trim()
  const email = dados.email.trim()

  if (!nome) erros.name = 'Informe o nome do mentor.'

  if (!email) {
    erros.email = 'Informe o e-mail de acesso.'
  } else if (!emailValido(email)) {
    erros.email = 'Informe um e-mail válido.'
  } else if (
    mentoresExistentes.some((m) => (m.email || '').trim().toLowerCase() === email.toLowerCase())
  ) {
    erros.email = 'Já existe um mentor com este e-mail.'
  }

  return erros
}

/** Escapa um valor para uso dentro de aspas num filtro do PocketBase. */
export function escaparValorFiltro(valor: string): string {
  return valor.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}
