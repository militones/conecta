import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Convite } from '../../lib/proposta'
import { Responder } from './Responder'

const rpc = vi.fn()
vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a) },
  supabaseConfigurado: true,
  urlBase: () => 'http://localhost/',
}))

const TOKEN = 'a'.repeat(64)

function convite(extra: Partial<Convite['cotacao']> = {}): Convite {
  return {
    cotacao: {
      numero: 7, nome: 'Semanal', status: 'aberta', responder_ate: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      fuso: 'America/Sao_Paulo', preciso_receber_ate: null, condicoes: 'Entrega na doca 2', observacoes: null, versao: 2,
      aceita_respostas: true, ...extra,
    },
    comprador: { empresa: 'Mercado A', filial: 'Matriz', cidade: 'Campinas', uf: 'SP' },
    fornecedor: { empresa: 'Distribuidora Um', representante: 'João' },
    itens: [
      { id: '11111111-1111-4111-8111-111111111111', descricao: 'Arroz 5 kg', marca: 'Marca X', gtin: '7891234567895', unidade: 'un', embalagem_padrao: 6, quantidade: 240, regra_marca: 'obrigatoria', marcas_aceitas: ['Marca X', 'Marca Y'], observacao: null },
      { id: '22222222-2222-4222-8222-222222222222', descricao: 'Feijão 1 kg', marca: null, gtin: null, unidade: 'un', embalagem_padrao: null, quantidade: 100, regra_marca: 'livre', marcas_aceitas: [], observacao: null },
    ],
    proposta: null,
    mudancas: [],
  }
}

function abrir() {
  return render(
    <MemoryRouter initialEntries={[`/responder/${TOKEN}`]}>
      <Routes><Route path="/responder/:token" element={<Responder />} /></Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  rpc.mockReset()
  localStorage.clear()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('página do vendedor', () => {
  it('mostra a cotação e envia a proposta em centavos', async () => {
    rpc.mockImplementation((nome: string) =>
      Promise.resolve(nome === 'vendedor_abrir' ? { data: convite(), error: null } : { data: { versao: 1 }, error: null }))
    const u = userEvent.setup()
    abrir()
    expect(await screen.findByRole('heading', { name: /Cotação nº 7 — Semanal/ })).toBeInTheDocument()
    expect(screen.getByText(/Entrega na doca 2/)).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('vendedor_abrir', { p_token: TOKEN })

    const arroz = screen.getByRole('listitem', { name: 'Arroz 5 kg' })
    await u.click(within(arroz).getByRole('button', { name: 'Tenho' }))
    await u.type(within(arroz).getByLabelText('Preço da embalagem (R$)'), '150,00')
    expect(within(arroz).getByText(/40 embalagens/)).toBeInTheDocument()
    await u.click(within(arroz).getByRole('button', { name: /Preencher com a quantidade pedida/ }))
    const feijao = screen.getByRole('listitem', { name: 'Feijão 1 kg' })
    await u.click(within(feijao).getByRole('button', { name: 'Não tenho' }))
    await u.type(screen.getByLabelText('Pedido mínimo (R$)'), '500')
    await u.type(screen.getByLabelText('Frete (R$)'), '0')
    await u.click(screen.getByLabelText('Pendente de confirmação'))
    await u.click(screen.getByRole('button', { name: /Enviar proposta/ }))

    await waitFor(() => expect(rpc).toHaveBeenCalledWith('vendedor_enviar', expect.anything()))
    const [, args] = rpc.mock.calls.find((c) => c[0] === 'vendedor_enviar')!
    expect(args.p_token).toBe(TOKEN)
    expect(args.p_dados).toMatchObject({
      cotacao_versao: 2, vendedor_nome: 'João', entrega_prevista: null, pedido_minimo_centavos: 50000, frete_centavos: 0,
      itens: [
        { item_id: '11111111-1111-4111-8111-111111111111', disponivel: true, marca: 'Marca X', unidades_por_embalagem: 6, preco_embalagem_centavos: 15000, estoque_unidades: 240 },
        { item_id: '22222222-2222-4222-8222-222222222222', disponivel: false },
      ],
    })
  })

  it('não envia com erro e aponta o campo', async () => {
    rpc.mockResolvedValue({ data: convite(), error: null })
    const u = userEvent.setup()
    abrir()
    const arroz = await screen.findByRole('listitem', { name: 'Arroz 5 kg' })
    await u.click(within(arroz).getByRole('button', { name: 'Tenho' }))
    await u.click(screen.getByRole('button', { name: /Enviar proposta/ }))
    expect(await within(arroz).findByText(/Preço da embalagem obrigatório/)).toBeInTheDocument()
    expect(screen.getByText(/pendente de confirmação"\./)).toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalledWith('vendedor_enviar', expect.anything())
  })

  it('guarda o rascunho no aparelho e recupera ao reabrir', async () => {
    rpc.mockResolvedValue({ data: convite(), error: null })
    const u = userEvent.setup()
    const { unmount } = abrir()
    const arroz = await screen.findByRole('listitem', { name: 'Arroz 5 kg' })
    await u.click(within(arroz).getByRole('button', { name: 'Tenho' }))
    await u.type(within(arroz).getByLabelText('Preço da embalagem (R$)'), '99,90')
    await waitFor(() => expect(localStorage.length).toBe(1), { timeout: 2000 })
    unmount()
    abrir()
    expect(await screen.findByText(/Recuperamos o que você tinha digitado/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('99,90')).toBeInTheDocument()
  })

  it('prazo encerrado: só leitura', async () => {
    rpc.mockResolvedValue({ data: convite({ aceita_respostas: false, responder_ate: '2020-01-01T00:00:00Z' }), error: null })
    abrir()
    expect(await screen.findByText(/O prazo de resposta terminou/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Enviar proposta/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Tenho' })[0]).toBeDisabled()
  })

  it('vendedor confirma o pedido informando a entrega', async () => {
    const pedido = {
      id: '99999999-9999-4999-8999-999999999999', numero: 12, status: 'emitido', criado_em: '2026-12-05T12:00:00Z',
      mercadoria_centavos: 600000, frete_centavos: 2000, total_centavos: 602000, pagamento: '28 dias', entrega_prevista: null,
      observacoes: null, respondido_em: null, resposta_vendedor: null, cancelado_em: null, motivo_cancelamento: null,
      itens: [{ descricao: 'Arroz 5 kg', unidade: 'un', marca: 'Marca X', unidades_por_embalagem: 6, embalagens: 40, unidades: 240, preco_embalagem_centavos: 15000, subtotal_centavos: 600000, entrega_prevista: null }],
    }
    rpc.mockImplementation((nome: string) => Promise.resolve(
      nome === 'vendedor_abrir' ? { data: convite(), error: null }
        : nome === 'vendedor_pedidos' ? { data: [pedido], error: null }
          : { data: null, error: null }))
    const u = userEvent.setup()
    abrir()
    expect(await screen.findByText('Pedido nº 12')).toBeInTheDocument()
    expect(screen.getByText(/40 emb\. × 6 = 240/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /Confirmar pedido/ }))
    expect(await screen.findByText('Informe a data prevista de entrega.')).toBeInTheDocument()
    const amanha = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    await u.type(screen.getByLabelText('Data de entrega'), amanha)
    await u.click(screen.getByRole('button', { name: /Confirmar pedido/ }))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('vendedor_responder_pedido', expect.objectContaining({
      p_token: TOKEN, p_pedido: pedido.id, p_aceitar: true, p_nome: 'João', p_entrega: amanha,
    })))
  })

  it('link inválido mostra orientação, sem dados', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Link inválido, revogado ou expirado', code: '22023' } })
    abrir()
    expect(await screen.findByText('Link inválido, revogado ou expirado')).toBeInTheDocument()
    expect(screen.getByText(/Peça um novo link ao comprador/)).toBeInTheDocument()
  })
})
