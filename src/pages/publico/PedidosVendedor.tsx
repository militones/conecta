import { Check, Package, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Aviso } from '../../components/ui'
import { rotuloUnidade } from '../../lib/catalogo'
import { brl } from '../../lib/dinheiro'
import { mensagemErro } from '../../lib/erros'
import { dataBr, formatarNoFuso, hojeNoFuso } from '../../lib/fuso'
import { supabase } from '../../lib/supabase'

export type PedidoVendedor = {
  id: string; numero: number; status: 'emitido' | 'confirmado' | 'recusado' | 'cancelado'; criado_em: string
  mercadoria_centavos: number; frete_centavos: number; total_centavos: number; pagamento: string | null
  entrega_prevista: string | null; observacoes: string | null; respondido_em: string | null; resposta_vendedor: string | null
  cancelado_em: string | null; motivo_cancelamento: string | null
  itens: { descricao: string; unidade: string; marca: string | null; unidades_por_embalagem: number; embalagens: number; unidades: number; preco_embalagem_centavos: number; subtotal_centavos: number; entrega_prevista: string | null }[]
}

const ROTULO: Record<PedidoVendedor['status'], { t: string; c: string }> = {
  emitido: { t: 'Aguardando sua confirmação', c: 'selo selo-alerta' },
  confirmado: { t: 'Confirmado', c: 'selo selo-ok' },
  recusado: { t: 'Recusado', c: 'selo selo-erro' },
  cancelado: { t: 'Cancelado pelo comprador', c: 'selo' },
}

/** Pedidos que o comprador emitiu para este vendedor (mesmo link da cotação). */
export function PedidosVendedor({ token, fuso, nomePadrao }: { token: string; fuso: string; nomePadrao: string }) {
  const [pedidos, setPedidos] = useState<PedidoVendedor[]>([])
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('vendedor_pedidos', { p_token: token })
    if (error) return setErro(mensagemErro(error))
    setPedidos(Array.isArray(data) ? (data as PedidoVendedor[]) : [])
  }, [token])

  useEffect(() => {
    void carregar()
  }, [carregar])

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>
  if (!pedidos.length) return null
  return (
    <section className="cartao" aria-labelledby="t-ped-v">
      <h2 id="t-ped-v"><Package size={20} aria-hidden="true" /> Seus pedidos</h2>
      {pedidos.map((p) => <Pedido key={p.id} p={p} token={token} fuso={fuso} nomePadrao={nomePadrao} aoResponder={carregar} />)}
    </section>
  )
}

function Pedido({ p, token, fuso, nomePadrao, aoResponder }: { p: PedidoVendedor; token: string; fuso: string; nomePadrao: string; aoResponder: () => Promise<void> }) {
  const [nome, setNome] = useState(nomePadrao)
  const [entrega, setEntrega] = useState(p.entrega_prevista ?? '')
  const [msg, setMsg] = useState('')
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [enviando, setEnviando] = useState(false)
  const hoje = hojeNoFuso(fuso)

  async function responder(aceitar: boolean) {
    setErro('')
    if (nome.trim().length < 2) return setErro('Informe seu nome.')
    if (aceitar && !entrega) return setErro('Informe a data prevista de entrega.')
    if (aceitar && entrega < hoje) return setErro('A data de entrega não pode estar no passado.')
    if (!aceitar && !window.confirm(`Recusar o pedido nº ${p.numero}? Os itens voltam para o comprador escolher outro fornecedor.`)) return
    setEnviando(true)
    const { error } = await supabase.rpc('vendedor_responder_pedido', {
      p_token: token, p_pedido: p.id, p_aceitar: aceitar, p_nome: nome.trim(), p_entrega: aceitar ? entrega : null, p_mensagem: msg.trim() || null,
    })
    setEnviando(false)
    if (error) return setErro(mensagemErro(error))
    setOk(aceitar ? 'Pedido confirmado. O comprador já foi avisado.' : 'Pedido recusado. O comprador já foi avisado.')
    await aoResponder()
  }

  return (
    <article className="item-vendedor" style={{ marginBottom: 12 }} aria-labelledby={`ped-${p.id}`}>
      <div className="entre linha">
        <strong id={`ped-${p.id}`}>Pedido nº {p.numero}</strong>
        <span className={ROTULO[p.status].c}>{ROTULO[p.status].t}</span>
      </div>
      <p className="pequeno fraco" style={{ margin: '.25rem 0' }}>Emitido em {formatarNoFuso(p.criado_em, fuso)}{p.pagamento && ` · pagamento: ${p.pagamento}`}</p>
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <ul className="pequeno" style={{ paddingLeft: '1.1rem', margin: '.5rem 0' }}>
        {p.itens.map((x, k) => (
          <li key={k}>
            <strong>{x.descricao}</strong>{x.marca && ` (${x.marca})`}: {x.embalagens} emb. × {x.unidades_por_embalagem} = {x.unidades} {rotuloUnidade(x.unidade)} · {brl(x.subtotal_centavos)}
            {x.entrega_prevista && ` · entrega ${dataBr(x.entrega_prevista)}`}
          </li>
        ))}
      </ul>
      <p style={{ margin: 0 }}>
        Mercadoria {brl(p.mercadoria_centavos)} + frete {brl(p.frete_centavos)} = <strong>{brl(p.total_centavos)}</strong>
      </p>
      <p className="pequeno" style={{ margin: '.25rem 0 0' }}>
        Entrega: {p.entrega_prevista ? dataBr(p.entrega_prevista) : <span className="sinal-alerta">a confirmar por você</span>}
      </p>
      {p.observacoes && <p className="pequeno fraco">Observações do comprador: {p.observacoes}</p>}
      {p.status === 'cancelado' && <p className="pequeno">Motivo: {p.motivo_cancelamento}</p>}
      {p.resposta_vendedor && <p className="pequeno fraco">Sua mensagem: {p.resposta_vendedor}</p>}

      {p.status === 'emitido' && (
        <div style={{ marginTop: '.75rem' }}>
          <div className="grade-campos">
            <div className="campo">
              <label htmlFor={`pn-${p.id}`}>Seu nome</label>
              <input id={`pn-${p.id}`} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor={`pe-${p.id}`}>Data de entrega</label>
              <input id={`pe-${p.id}`} type="date" min={hoje} value={entrega} onChange={(e) => setEntrega(e.target.value)} />
            </div>
            <div className="campo" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor={`pm-${p.id}`}>Mensagem ao comprador (opcional)</label>
              <input id={`pm-${p.id}`} maxLength={300} value={msg} onChange={(e) => setMsg(e.target.value)} />
            </div>
          </div>
          <div className="linha">
            <button className="btn" disabled={enviando} onClick={() => void responder(true)}><Check size={18} aria-hidden="true" /> Confirmar pedido</button>
            <button className="btn btn-sec" disabled={enviando} onClick={() => void responder(false)}><X size={18} aria-hidden="true" /> Recusar</button>
          </div>
        </div>
      )}
    </article>
  )
}
