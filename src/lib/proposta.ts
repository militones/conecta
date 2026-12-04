/**
 * Proposta do vendedor (página pública do link). Tudo aqui é conferido de
 * novo no banco; esta validação existe para apontar o erro no campo certo
 * antes do envio, no celular.
 */
import { normalizar } from './catalogo'
import { reaisParaCentavos } from './dinheiro'
import { inteiroBr } from './importacao/mapeamento'

export type RegraMarca = 'livre' | 'preferencial' | 'obrigatoria'

export type ItemConvite = {
  id: string
  descricao: string
  marca: string | null
  gtin: string | null
  unidade: string
  embalagem_padrao: number | null
  quantidade: number
  regra_marca: RegraMarca
  marcas_aceitas: string[]
  observacao: string | null
}

export type PropostaItemServidor = {
  item_id: string
  disponivel: boolean
  marca: string | null
  unidades_por_embalagem: number | null
  preco_embalagem_centavos: number | null
  estoque_unidades: number | null
  entrega_prevista: string | null
  observacao: string | null
}

export type PropostaServidor = {
  situacao: 'enviada' | 'recusada'
  motivo_recusa: string | null
  vendedor_nome: string
  pedido_minimo_centavos: number | null
  frete_centavos: number | null
  pagamento: string | null
  entrega_prevista: string | null
  valida_ate: string | null
  observacoes: string | null
  versao: number
  cotacao_versao: number
  enviada_em: string
  itens: PropostaItemServidor[]
}

export type Convite = {
  cotacao: {
    numero: number
    nome: string
    status: string
    responder_ate: string
    fuso: string
    preciso_receber_ate: string | null
    condicoes: string | null
    observacoes: string | null
    versao: number
    aceita_respostas: boolean
  }
  comprador: { empresa: string; filial: string; cidade: string | null; uf: string | null }
  fornecedor: { empresa: string; representante: string | null }
  itens: ItemConvite[]
  proposta: PropostaServidor | null
  mudancas: { versao: number; descricao: string; criado_em: string }[]
}

export type RascunhoItem = {
  /** null = ainda não respondido (vira pendência, nunca "não tem"). */
  disponivel: boolean | null
  marca: string
  emb: string
  preco: string
  estoque: string
  entrega: string
  observacao: string
}

export type Rascunho = {
  vendedor_nome: string
  pedido_minimo: string
  frete: string
  pagamento: string
  /** Data 3: o vendedor informa a data OU marca "pendente de confirmação". */
  entrega_pendente: boolean
  entrega: string
  valida_ate: string
  observacoes: string
  itens: Record<string, RascunhoItem>
}

const reais = (c: number | null | undefined) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','))

function itemVazio(i: ItemConvite): RascunhoItem {
  const marcaPadrao =
    i.regra_marca === 'obrigatoria'
      ? (i.marcas_aceitas.find((m) => normalizar(m) === normalizar(i.marca)) ?? (i.marcas_aceitas.length === 1 ? i.marcas_aceitas[0]! : ''))
      : (i.marca ?? '')
  return { disponivel: null, marca: marcaPadrao, emb: i.embalagem_padrao ? String(i.embalagem_padrao) : '', preco: '', estoque: '', entrega: '', observacao: '' }
}

/** Começa da última proposta enviada (se houver) ou de campos vazios. */
export function rascunhoInicial(c: Convite): Rascunho {
  const p = c.proposta
  const itens: Record<string, RascunhoItem> = {}
  for (const i of c.itens) {
    const s = p?.itens.find((x) => x.item_id === i.id)
    itens[i.id] = s
      ? {
          disponivel: s.disponivel,
          marca: s.marca ?? '',
          emb: s.unidades_por_embalagem != null ? String(s.unidades_por_embalagem) : itemVazio(i).emb,
          preco: reais(s.preco_embalagem_centavos),
          estoque: s.estoque_unidades != null ? String(s.estoque_unidades) : '',
          entrega: s.entrega_prevista ?? '',
          observacao: s.observacao ?? '',
        }
      : itemVazio(i)
  }
  const enviada = p?.situacao === 'enviada'
  return {
    vendedor_nome: p?.vendedor_nome ?? c.fornecedor.representante ?? '',
    pedido_minimo: enviada ? reais(p.pedido_minimo_centavos) : '',
    frete: enviada ? reais(p.frete_centavos) : '',
    pagamento: enviada ? (p.pagamento ?? '') : '',
    entrega_pendente: enviada ? !p.entrega_prevista : false,
    entrega: enviada ? (p.entrega_prevista ?? '') : '',
    valida_ate: enviada ? (p.valida_ate ?? '') : '',
    observacoes: enviada ? (p.observacoes ?? '') : '',
    itens,
  }
}

/** Inteiro >= 0 ("1.200" = 1200). null se vazio, NaN se inválido. */
function inteiroOuVazio(v: string): number | null {
  const s = v.trim()
  if (!s) return null
  if (s === '0') return 0
  const n = inteiroBr(s)
  return n == null ? NaN : n
}

export type ErrosProposta = { geral: string[]; itens: Record<string, string[]> }

export type DadosEnvio = {
  cotacao_versao: number
  vendedor_nome: string
  pedido_minimo_centavos: number | null
  frete_centavos: number | null
  pagamento: string | null
  entrega_prevista: string | null
  valida_ate: string | null
  observacoes: string | null
  itens: {
    item_id: string
    disponivel: boolean
    marca: string | null
    unidades_por_embalagem: number | null
    preco_embalagem_centavos: number | null
    estoque_unidades: number | null
    entrega_prevista: string | null
    observacao: string | null
  }[]
}

const texto = (s: string) => s.trim() || null

/** Valida o rascunho e monta o envio. `hoje` = AAAA-MM-DD no fuso da cotação. */
export function montarEnvio(c: Convite, r: Rascunho, hoje: string): { erros: ErrosProposta; dados: DadosEnvio | null } {
  const erros: ErrosProposta = { geral: [], itens: {} }
  const nome = r.vendedor_nome.trim()
  if (nome.length < 2) erros.geral.push('Informe seu nome.')
  else if (nome.length > 120) erros.geral.push('Nome muito longo.')

  // Mínimo e frete são obrigatórios (0 vale): sem eles o comprador não consegue
  // calcular o custo do pedido, e a proposta fica fora do cálculo automático.
  const minimo = reaisParaCentavos(r.pedido_minimo)
  if (minimo == null) erros.geral.push('Informe o pedido mínimo (0 se não houver).')
  else if (Number.isNaN(minimo)) erros.geral.push('Pedido mínimo inválido (use 1.234,56).')
  const frete = reaisParaCentavos(r.frete)
  if (frete == null) erros.geral.push('Informe o frete (0 se for grátis).')
  else if (Number.isNaN(frete)) erros.geral.push('Frete inválido (use 1.234,56).')
  if (r.pagamento.trim().length > 120) erros.geral.push('Condição de pagamento: máximo de 120 caracteres.')
  if (r.observacoes.trim().length > 1000) erros.geral.push('Observações: máximo de 1000 caracteres.')

  if (!r.entrega_pendente && !r.entrega) erros.geral.push('Informe a data prevista de entrega ou marque "pendente de confirmação".')
  if (!r.entrega_pendente && r.entrega && r.entrega < hoje) erros.geral.push('A data prevista de entrega não pode estar no passado.')
  if (r.valida_ate && r.valida_ate < hoje) erros.geral.push('A validade da proposta não pode estar no passado.')

  const itens: DadosEnvio['itens'] = []
  for (const i of c.itens) {
    const x = r.itens[i.id]
    if (!x || x.disponivel == null) continue
    const e: string[] = []
    const marca = texto(x.marca)
    if (marca && marca.length > 80) e.push('Marca: máximo de 80 caracteres.')
    if (x.observacao.trim().length > 300) e.push('Observação: máximo de 300 caracteres.')
    let emb: number | null = null
    let preco: number | null = null
    let estoque: number | null = null
    let entrega: string | null = null
    if (x.disponivel) {
      emb = inteiroOuVazio(x.emb)
      if (emb == null || Number.isNaN(emb) || emb < 1 || emb > 100000) {
        e.push('Unidades por embalagem: número inteiro maior que zero.')
        emb = null
      }
      preco = reaisParaCentavos(x.preco)
      if (preco == null || Number.isNaN(preco) || preco < 1) {
        e.push('Preço da embalagem obrigatório (ex.: 89,90).')
        preco = null
      }
      estoque = inteiroOuVazio(x.estoque)
      if (estoque == null || Number.isNaN(estoque)) {
        e.push('Informe quanto consegue entregar (número inteiro; pode ser a quantidade pedida).')
        estoque = null
      } else if (emb && estoque < emb) {
        e.push('A quantidade disponível precisa dar pelo menos uma embalagem.')
      }
      entrega = x.entrega || null
      if (entrega && entrega < hoje) e.push('A entrega do item não pode estar no passado.')
      if (i.regra_marca === 'obrigatoria' && !i.marcas_aceitas.some((m) => normalizar(m) === normalizar(marca))) {
        e.push(`Marca obrigatória: ${i.marcas_aceitas.join(', ')}.`)
      }
    }
    if (e.length) erros.itens[i.id] = e
    itens.push({
      item_id: i.id,
      disponivel: x.disponivel,
      marca,
      unidades_por_embalagem: emb,
      preco_embalagem_centavos: preco,
      estoque_unidades: estoque,
      entrega_prevista: entrega,
      observacao: texto(x.observacao),
    })
  }
  if (!itens.length) erros.geral.push('Responda pelo menos um item (tenho ou não tenho).')

  const ok = !erros.geral.length && !Object.keys(erros.itens).length
  return {
    erros,
    dados: ok
      ? {
          cotacao_versao: c.cotacao.versao,
          vendedor_nome: nome,
          pedido_minimo_centavos: minimo,
          frete_centavos: frete,
          pagamento: texto(r.pagamento),
          entrega_prevista: r.entrega_pendente ? null : r.entrega,
          valida_ate: r.valida_ate || null,
          observacoes: texto(r.observacoes),
          itens,
        }
      : null,
  }
}

/** Resumo para o rodapé fixo da página do vendedor. */
export function resumoRascunho(c: Convite, r: Rascunho) {
  let respondidos = 0
  let tem = 0
  let total = 0
  let totalCompleto = true
  for (const i of c.itens) {
    const x = r.itens[i.id]
    if (!x || x.disponivel == null) continue
    respondidos++
    if (!x.disponivel) continue
    tem++
    const emb = inteiroOuVazio(x.emb)
    const preco = reaisParaCentavos(x.preco)
    if (!emb || Number.isNaN(emb) || !preco || Number.isNaN(preco)) {
      totalCompleto = false
      continue
    }
    total += Math.ceil(i.quantidade / emb) * preco
  }
  return { respondidos, tem, total, totalCompleto, itens: c.itens.length }
}

/** Preço por unidade (centavos, pode ser fracionário) — só para exibir. */
export const precoUnidade = (precoEmbalagem: number, unidades: number) => precoEmbalagem / unidades

// ---------------------------------------------------------------------
// Envio do link pelo comprador (WhatsApp / e-mail / copiar)
// ---------------------------------------------------------------------
export const linkVendedor = (base: string, token: string) => `${base.replace(/#.*$/, '')}#/responder/${token}`

/** Telefone brasileiro para o wa.me (só dígitos, com 55). null se não der. */
export function telefoneWhatsapp(tel: string | null | undefined): string | null {
  const d = (tel ?? '').replace(/\D/g, '').replace(/^0+/, '')
  if (/^55\d{10,11}$/.test(d)) return d
  if (/^\d{10,11}$/.test(d)) return `55${d}`
  return null
}

export function mensagemConvite(p: { comprador: string; numero: number; nome: string; prazo: string; link: string; contato?: string | null }) {
  return [
    `Olá${p.contato ? `, ${p.contato}` : ''}! ${p.comprador} convida você para a cotação nº ${p.numero} (${p.nome}).`,
    `Responda pelo celular até ${p.prazo}:`,
    p.link,
    'O link é só seu — não encaminhe.',
  ].join('\n')
}

export const urlWhatsapp = (tel: string | null, mensagem: string) =>
  `https://wa.me/${tel ?? ''}?text=${encodeURIComponent(mensagem)}`

export const urlEmail = (email: string, assunto: string, corpo: string) =>
  `mailto:${email.replace(/[?&#\s]/g, '')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`
