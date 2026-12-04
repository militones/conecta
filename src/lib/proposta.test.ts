import { brl, centavosParaReais, reaisParaCentavos } from './dinheiro'
import {
  linkVendedor, mensagemConvite, montarEnvio, rascunhoInicial, resumoRascunho, telefoneWhatsapp, urlEmail, urlWhatsapp,
  type Convite,
} from './proposta'

const HOJE = '2026-12-05'

function convite(extra: Partial<Convite> = {}): Convite {
  return {
    cotacao: {
      numero: 7, nome: 'Semanal', status: 'aberta', responder_ate: '2026-12-08T21:00:00Z', fuso: 'America/Sao_Paulo',
      preciso_receber_ate: null, condicoes: null, observacoes: null, versao: 3, aceita_respostas: true,
    },
    comprador: { empresa: 'Mercado A', filial: 'Matriz', cidade: null, uf: null },
    fornecedor: { empresa: 'Distribuidora Um', representante: 'João' },
    itens: [
      { id: 'i1', descricao: 'Arroz 5 kg', marca: 'Marca X', gtin: null, unidade: 'un', embalagem_padrao: 6, quantidade: 240, regra_marca: 'obrigatoria', marcas_aceitas: ['Marca X', 'Marca Y'], observacao: null },
      { id: 'i2', descricao: 'Feijão 1 kg', marca: null, gtin: null, unidade: 'un', embalagem_padrao: null, quantidade: 100, regra_marca: 'livre', marcas_aceitas: [], observacao: null },
    ],
    proposta: null,
    mudancas: [],
    ...extra,
  }
}

describe('dinheiro', () => {
  it('converte reais em centavos sem ponto flutuante', () => {
    expect(reaisParaCentavos('1.234,56')).toBe(123456)
    expect(reaisParaCentavos('R$ 89,9')).toBe(8990)
    expect(reaisParaCentavos('0,10')).toBe(10)
    expect(reaisParaCentavos('')).toBeNull()
    expect(reaisParaCentavos('12.5')).toBeNaN()
    expect(reaisParaCentavos('-3')).toBeNaN()
    expect(centavosParaReais(8990)).toBe('89,90')
    expect(brl(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56')
  })
})

describe('rascunho da proposta', () => {
  it('começa vazio, com embalagem e marca de referência', () => {
    const r = rascunhoInicial(convite())
    expect(r.vendedor_nome).toBe('João')
    expect(r.itens.i1).toMatchObject({ disponivel: null, marca: 'Marca X', emb: '6' })
    expect(r.itens.i2).toMatchObject({ disponivel: null, marca: '', emb: '' })
  })
  it('retoma a última proposta enviada', () => {
    const c = convite({
      proposta: {
        situacao: 'enviada', motivo_recusa: null, vendedor_nome: 'Ana', pedido_minimo_centavos: 50000, frete_centavos: null,
        pagamento: '28 dias', entrega_prevista: null, valida_ate: '2026-12-10', observacoes: null, versao: 2, cotacao_versao: 3,
        enviada_em: '2026-12-04T10:00:00Z',
        itens: [{ item_id: 'i2', disponivel: true, marca: 'Boa', unidades_por_embalagem: 10, preco_embalagem_centavos: 7990, estoque_unidades: 0, entrega_prevista: null, observacao: null }],
      },
    })
    const r = rascunhoInicial(c)
    expect(r).toMatchObject({ vendedor_nome: 'Ana', pedido_minimo: '500,00', frete: '', entrega_pendente: true, valida_ate: '2026-12-10' })
    expect(r.itens.i2).toMatchObject({ disponivel: true, marca: 'Boa', emb: '10', preco: '79,90', estoque: '0' })
    expect(r.itens.i1!.disponivel).toBeNull()
  })
})

describe('montarEnvio', () => {
  const preencher = () => {
    const c = convite()
    const r = rascunhoInicial(c)
    r.entrega = '2026-12-07'
    r.pedido_minimo = '500'
    r.frete = '0'
    r.itens.i1 = { ...r.itens.i1!, disponivel: true, preco: '150,00', estoque: '1.200' }
    r.itens.i2 = { ...r.itens.i2!, disponivel: false }
    return { c, r }
  }

  it('monta o envio em centavos e inteiros', () => {
    const { c, r } = preencher()
    const { erros, dados } = montarEnvio(c, r, HOJE)
    expect(erros).toEqual({ geral: [], itens: {} })
    expect(dados).toMatchObject({ cotacao_versao: 3, vendedor_nome: 'João', pedido_minimo_centavos: 50000, frete_centavos: 0, entrega_prevista: '2026-12-07' })
    expect(dados!.itens).toEqual([
      { item_id: 'i1', disponivel: true, marca: 'Marca X', unidades_por_embalagem: 6, preco_embalagem_centavos: 15000, estoque_unidades: 1200, entrega_prevista: null, observacao: null },
      { item_id: 'i2', disponivel: false, marca: null, unidades_por_embalagem: null, preco_embalagem_centavos: null, estoque_unidades: null, entrega_prevista: null, observacao: null },
    ])
  })

  it('item não respondido fica de fora (pendência), nunca vira "não tem"', () => {
    const { c, r } = preencher()
    r.itens.i2!.disponivel = null
    expect(montarEnvio(c, r, HOJE).dados!.itens.map((i) => i.item_id)).toEqual(['i1'])
  })

  it('exige data de entrega OU "pendente de confirmação"', () => {
    const { c, r } = preencher()
    r.entrega = ''
    expect(montarEnvio(c, r, HOJE).erros.geral.join(' ')).toMatch(/pendente de confirma/)
    r.entrega_pendente = true
    const { dados } = montarEnvio(c, r, HOJE)
    expect(dados!.entrega_prevista).toBeNull()
  })

  it('aponta erros por item: preço, embalagem, marca obrigatória, datas', () => {
    const { c, r } = preencher()
    r.itens.i1 = { ...r.itens.i1!, marca: 'Marca Z', preco: '', emb: '0', estoque: '2,5', entrega: '2026-12-01' }
    const { erros, dados } = montarEnvio(c, r, HOJE)
    expect(dados).toBeNull()
    const e = erros.itens.i1!.join(' ')
    expect(e).toMatch(/Unidades por embalagem/)
    expect(e).toMatch(/Preço/)
    expect(e).toMatch(/consegue entregar/)
    expect(e).toMatch(/passado/)
    expect(e).toMatch(/Marca obrigatória: Marca X, Marca Y/)
  })

  it('marca obrigatória aceita diferença de caixa e acento', () => {
    const { c, r } = preencher()
    r.itens.i1!.marca = ' marca y '
    expect(montarEnvio(c, r, HOJE).erros.itens).toEqual({})
  })

  it('exige mínimo e frete (0 vale) e quantidade disponível', () => {
    const { c, r } = preencher()
    r.pedido_minimo = ''
    r.frete = ''
    r.itens.i1!.estoque = ''
    const { erros } = montarEnvio(c, r, HOJE)
    expect(erros.geral.join(' ')).toMatch(/pedido mínimo \(0 se não houver\)/)
    expect(erros.geral.join(' ')).toMatch(/frete \(0 se for grátis\)/)
    expect(erros.itens.i1!.join(' ')).toMatch(/consegue entregar/)
    r.itens.i1!.estoque = '3'
    expect(montarEnvio(c, r, HOJE).erros.itens.i1!.join(' ')).toMatch(/pelo menos uma embalagem/)
  })

  it('exige nome e pelo menos um item respondido', () => {
    const c = convite()
    const r = rascunhoInicial(c)
    r.vendedor_nome = ' '
    r.entrega_pendente = true
    const g = montarEnvio(c, r, HOJE).erros.geral.join(' ')
    expect(g).toMatch(/seu nome/)
    expect(g).toMatch(/pelo menos um item/)
  })
})

describe('resumo', () => {
  it('estima o total em embalagens inteiras', () => {
    const c = convite()
    const r = rascunhoInicial(c)
    r.itens.i1 = { ...r.itens.i1!, disponivel: true, preco: '150,00' } // 240/6 = 40 emb
    r.itens.i2 = { ...r.itens.i2!, disponivel: true, emb: '12', preco: '10,00' } // ceil(100/12) = 9 emb
    expect(resumoRascunho(c, r)).toEqual({ respondidos: 2, tem: 2, total: 40 * 15000 + 9 * 1000, totalCompleto: true, itens: 2 })
    r.itens.i2!.preco = ''
    expect(resumoRascunho(c, r).totalCompleto).toBe(false)
  })
})

describe('envio do link', () => {
  it('monta o link do vendedor no hash', () => {
    expect(linkVendedor('https://x.github.io/conecta/', 'ab'.repeat(32))).toBe(`https://x.github.io/conecta/#/responder/${'ab'.repeat(32)}`)
    expect(linkVendedor('http://localhost:5173/#/app', 'cd')).toBe('http://localhost:5173/#/responder/cd')
  })
  it('normaliza telefone para o WhatsApp', () => {
    expect(telefoneWhatsapp('(11) 98765-4321')).toBe('5511987654321')
    expect(telefoneWhatsapp('+55 11 3333-4444')).toBe('551133334444')
    expect(telefoneWhatsapp('011 98765-4321')).toBe('5511987654321')
    expect(telefoneWhatsapp('123')).toBeNull()
    expect(telefoneWhatsapp(null)).toBeNull()
  })
  it('codifica a mensagem nos links', () => {
    const m = mensagemConvite({ comprador: 'Mercado A&B', numero: 7, nome: 'Semanal', prazo: '08/12/2026, 18:00', link: 'https://l/#/responder/x', contato: 'João' })
    expect(m).toContain('Olá, João! Mercado A&B convida você para a cotação nº 7')
    expect(urlWhatsapp('5511987654321', m)).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=Ol%C3%A1/)
    expect(urlWhatsapp(null, m)).toMatch(/^https:\/\/wa\.me\/\?text=/)
    const mail = urlEmail('a@b.com', 'Cotação nº 7', m)
    expect(mail).toMatch(/^mailto:a@b\.com\?subject=Cota%C3%A7%C3%A3o/)
    expect(mail).toContain('A%26B')
  })
})
