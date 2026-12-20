import pb from '@/lib/pocketbase/client'
import { Course } from '@/types'

// Lista completa — usada pelas telas do aluno (base pequena). NÃO usar em
// telas admin para contagem; para isso há getCoursesPaged.
// PASSO 1A: expand 'instructors' para as telas lerem nome/foto do instrutor
// (leitura pública de instructors, migração 0206).
export const getCourses = async (): Promise<Course[]> => {
  return await pb.collection('courses').getFullList<Course>({
    sort: '-created',
    expand: 'instructors',
  })
}

// Versão paginada no servidor para telas admin / contagens.
export const getCoursesPaged = async (page = 1, perPage = 50) => {
  const res = await pb.collection('courses').getList<Course>(page, perPage, { sort: '-created' })
  return { items: res.items, totalItems: res.totalItems }
}

export const getCourse = async (id: string) => {
  // PASSO 1C: expand 'instructors' para o bloco "Sobre o professor" da página
  // do curso (mesmo padrão do getCourses; leitura pública, migração 0206).
  return await pb.collection('courses').getOne<Course>(id, { expand: 'instructors' })
}

export const createCourse = async (data: FormData) => {
  return await pb.collection('courses').create<Course>(data)
}

export const updateCourse = async (id: string, data: FormData) => {
  return await pb.collection('courses').update<Course>(id, data)
}

export const deleteCourse = async (id: string) => {
  return await pb.collection('courses').delete(id)
}
