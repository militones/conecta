import type { ProdutoExistente } from './importacao/mapeamento'
import { supabase } from './supabase'

/** Todos os produtos da empresa (em páginas de 1000), para conferir duplicidade e correspondência. */
export async function todosProdutos(org: string): Promise<ProdutoExistente[]> {
  const todos: ProdutoExistente[] = []
  for (let de = 0; de < 50000; de += 1000) {
    const { data, error } = await supabase
      .from('produtos')
      .select('id, descricao, marca, codigo_interno, gtin')
      .eq('organization_id', org)
      .order('id')
      .range(de, de + 999)
    if (error) throw error
    todos.push(...((data as ProdutoExistente[] | null) ?? []))
    if (!data || data.length < 1000) break
  }
  return todos
}

/** Escapa curingas do filtro "ilike" (%, _ e vírgula do PostgREST). */
export function termoBusca(t: string): string {
  return t.trim().replace(/[%_\\]/g, (c) => `\\${c}`).replace(/[,()]/g, ' ')
}
