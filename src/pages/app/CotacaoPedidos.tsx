import { Ban, Download, MessageCircle, Package } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Aviso } from '../../components/ui'
import { rotuloUnidade } from '../../lib/catalogo'
import { brl } from '../../lib/dinheiro'
import { mensagemErro } from '../../lib/erros'
import { dataBr, formatarNoFuso } from '../../lib/fuso'
import { telefoneWhatsapp, urlWhatsapp } from '../../lib/proposta'
import { supabase } from '../../lib/supabase'
import { celulaCsv } from '../mapa/formatos'
import type { Fornecedor } from './Fornecedores'

type Pedido = {
  id: string; numero: number; fornecedor_id: string; status: 'emitido' | 'confirmado' | 'recusado' | 'cancelado'
  mercadoria_centavos: number; frete_centavos: number; total_centavos: number; pagamento: string | null
  entrega_prevista: string | null; observacoes: string | null; criado_em: string; respondido_em: string | null
  respondido_por_nome: string | null; resposta_vendedor: string | null; cancelado_em: string | null; motivo_cancelamento: string | null
  proposta_versao: number
}
type PedidoItem = {
  pedido_id: string; descricao: string; unidade: string; marca: string | null; unidades_por_embalagem: number
  embalagens: number; unidades: number; preco_embalagem_centavos: number; subtotal_centavos: number; entrega_prevista: string | null
}

const STATUS: Record<Pedido['status'], { rotulo: string; classe: string }> = {
  emitido: { rotulo: 'Aguardando o fornecedor', classe: 'selo selo-alerta' },
  confirmado: { rotulo: 'Confirmado', classe: 'selo selo-ok' },
  recusado: { rotulo: 'Recusado pelo fornecedor', classe: 'selo selo-erro' },
  cancelado: { rotulo: 'Cancelado', classe: 'selo' },
}

type Props = { cotacaoId: string; numero: number; fuso: string; carteira: Fornecedor[]; pode: boolean; comprador: string; versao: number; onMudou: () => Promise<void> }

/** Pedidos emitidos a partir do mapa desta cotação. */
export function PedidosCotacao({ cotacaoId, numero, fuso, carteira, pode, comprador, versao, onMudou }: Props) {
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [itens, setItens] = useState<PedidoItem[]>([])
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  const carregar = useCallback(async () => {
    const [p, i] = await Promise.all([
      supabase.from('pedidos').select('*').eq('cotacao_id', cotacaoId).order('numero'),
      supabase.from('pedido_itens').select('pedido_id, descricao, unidade, marca, unidades_por_embalagem, embalagens, unidades, preco_embalagem_centavos, subtotal_centavos, entrega_prevista').eq('cotacao_id', cotacaoId).order('descricao').limit(20000),
    ])
    const falha = [p, i].find((x) => x.error)
    if (falha?.error) setErro(mensagemErro(falha.error))
    setPedidos((p.data as Pedido[] | null) ?? [])
    setItens((i.data as PedidoItem[] | null) ?? [])
  }, [cotacaoId])

  useEffect(() => {
    void carregar()
    const t = setInterval(() => void carregar(), 60_000)
    return () => clearInterval(t)
  }, [carregar, versao])

  if (!pedidos.length) return null
  const nome = (id: string) => carteira.find((f) => f.id === id)?.empresa ?? 'Fornecedor'

  async function cancelar(p: Pedido) {
    const motivo = window.prompt(`Cancelar o pedido nº ${p.numero} (${nome(p.fornecedor_id)})? Os itens voltam para o mapa.\n\nMotivo (obrigatório):`)
    if (motivo === null) return
    setErro('')
    setOk('')
    const { error } = await supabase.rpc('cancelar_pedido', { p_pedido: p.id, p_motivo: motivo })
    if (error) return setErro(mensagemErro(error))
    setOk(`Pedido nº ${p.numero} cancelado. Avise o fornecedor.`)
    await carregar()
    await onMudou()
  }

  function exportar(p: Pedido) {
    const linhas = [['Pedido', 'Fornecedor', 'Produto', 'Marca', 'Unid./emb.', 'Embalagens', 'Unidades', 'Preço emb. (R$)', 'Subtotal (R$)']]
    for (const x of itens.filter((i) => i.pedido_id === p.id)) {
      linhas.push([String(p.numero), nome(p.fornecedor_id), x.descricao, x.marca ?? '', String(x.unidades_por_embalagem), String(x.embalagens),
        String(x.unidades), (x.preco_embalagem_centavos / 100).toFixed(2).replace('.', ','), (x.subtotal_centavos / 100).toFixed(2).replace('.', ',')])
    }
    linhas.push(['', '', 'Frete', '', '', '', '', '', (p.frete_centavos / 100).toFixed(2).replace('.', ',')])
    linhas.push(['', '', 'Total', '', '', '', '', '', (p.total_centavos / 100).toFixed(2).replace('.', ',')])
    const csv = '﻿' + linhas.map((l) => l.map(celulaCsv).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `pedido-${p.numero}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const ativos = pedidos.filter((p) => p.status === 'emitido' || p.status === 'confirmado')

  return (
    <section className="cartao" aria-labelledby="t-ped">
      <div className="cartao-cab">
        <h2 id="t-ped"><Package size={20} aria-hidden="true" /> Pedidos ({ativos.length} ativo(s))</h2>
        <strong>{brl(ativos.reduce((s, p) => s + p.total_centavos, 0))}</strong>
      </div>
      <p className="fraco pequeno">Cada fornecedor vê só o próprio pedido, pelo mesmo link da cotação, e confirma (com a data de entrega) ou recusa.</p>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {ok && <Aviso tipo="sucesso">{ok}</Aviso>}
      <ul className="convites">
        {pedidos.map((p) => {
          const f = carteira.find((x) => x.id === p.fornecedor_id)
          const tel = telefoneWhatsapp(f?.telefone)
          const msg = `Olá${f?.representante ? `, ${f.representante}` : ''}! ${comprador} emitiu o pedido nº ${p.numero} (cotação nº ${numero}), total ${brl(p.total_centavos)}. ` +
            'Abra o mesmo link da cotação para conferir e confirmar a entrega.'
          const its = itens.filter((i) => i.pedido_id === p.id)
          return (
            <li key={p.id}>
              <div className="entre linha" style={{ alignItems: 'flex-start' }}>
                <div>
                  <strong>Pedido nº {p.numero} — {nome(p.fornecedor_id)}</strong> <span className={STATUS[p.status].classe}>{STATUS[p.status].rotulo}</span>
                  <div className="pequeno fraco">
                    Emitido {formatarNoFuso(p.criado_em, fuso)} · {its.length} item(ns) · mercadoria {brl(p.mercadoria_centavos)} + frete {brl(p.frete_centavos)} = <strong>{brl(p.total_centavos)}</strong>
                  </div>
                  <div className="pequeno">
                    Entrega: {p.entrega_prevista ? dataBr(p.entrega_prevista) : <span className="sinal-alerta">pendente de confirmação</span>}
                    {p.pagamento && ` · ${p.pagamento}`}
                  </div>
                  {p.respondido_em && (
                    <div className="pequeno fraco">
                      {p.status === 'recusado' ? 'Recusado' : 'Confirmado'} por {p.respondido_por_nome} em {formatarNoFuso(p.respondido_em, fuso)}
                      {p.resposta_vendedor && `: “${p.resposta_vendedor}”`}
                    </div>
                  )}
                  {p.status === 'cancelado' && <div className="pequeno fraco">Cancelado em {formatarNoFuso(p.cancelado_em, fuso)}: {p.motivo_cancelamento}</div>}
                </div>
                <div className="linha">
                  <button className="btn btn-sec" onClick={() => exportar(p)}><Download size={16} aria-hidden="true" /> CSV</button>
                  {p.status === 'emitido' && (
                    <a className="btn btn-sec" href={urlWhatsapp(tel, msg)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> Avisar</a>
                  )}
                  {pode && (p.status === 'emitido' || p.status === 'confirmado') && (
                    <button className="btn btn-sec" onClick={() => void cancelar(p)}><Ban size={16} aria-hidden="true" /> Cancelar</button>
                  )}
                </div>
              </div>
              <details style={{ marginTop: 8 }}>
                <summary className="pequeno">Itens do pedido</summary>
                <div className="tabela-rolagem">
                  <table>
                    <thead><tr><th>Produto</th><th>Marca</th><th className="num">Embalagens</th><th className="num">Unidades</th><th className="num">Preço emb.</th><th className="num">Subtotal</th></tr></thead>
                    <tbody>
                      {its.map((x, k) => (
                        <tr key={k}>
                          <td>{x.descricao}{x.entrega_prevista && <div className="pequeno fraco">entrega {dataBr(x.entrega_prevista)}</div>}</td>
                          <td>{x.marca ?? '—'}</td>
                          <td className="num">{x.embalagens} × {x.unidades_por_embalagem}</td>
                          <td className="num">{x.unidades} {rotuloUnidade(x.unidade)}</td>
                          <td className="num">{brl(x.preco_embalagem_centavos)}</td>
                          <td className="num">{brl(x.subtotal_centavos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
