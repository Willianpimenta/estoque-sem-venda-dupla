import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { api, type Movimentacao, type Produto, quando, reais } from './api';

const NOME_TIPO = { entrada: 'Entrada', venda: 'Venda', cancelamento: 'Cancelamento' };

export function Estoque() {
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<number | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      const { itens } = await api.produtos(busca);
      setProdutos(itens);
      setErro('');
      return itens;
    } catch (e) {
      setErro((e as Error).message);
      return [];
    }
  }, [busca]);

  useEffect(() => {
    let ativo = true;
    const espera = setTimeout(async () => {
      const itens = await carregar();
      if (ativo) setAberto((atual) => atual ?? itens[0]?.id ?? null);
    }, 150);
    return () => {
      ativo = false;
      clearTimeout(espera);
    };
  }, [carregar]);

  const produto = produtos?.find((p) => p.id === aberto);
  const repor = produtos?.filter((p) => p.quantidade <= p.estoqueMinimo).length ?? 0;

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Estoque</h1>
          <p>{produtos && (repor > 0 ? `${repor} de ${produtos.length} produtos para repor` : 'Tudo acima do mínimo')}</p>
        </div>
        <input
          type="search"
          placeholder="Buscar por nome ou SKU"
          aria-label="Buscar produto"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </header>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="duas-colunas">
        <div className="rolagem">
          <table>
            <thead>
              <tr>
                <th>Produto</th>
                <th className="numero">Preço</th>
                <th className="numero">Em estoque</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {produtos?.map((p) => (
                <tr key={p.id} aria-selected={p.id === aberto} onClick={() => setAberto(p.id)}>
                  <td>
                    <button type="button" className="nome">{p.nome}</button>
                    <small>{p.sku}</small>
                  </td>
                  <td className="numero">{reais(p.precoCentavos)}</td>
                  <td className="numero quantidade">{p.quantidade}</td>
                  <td><Situacao produto={p} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {produtos?.length === 0 && <p className="vazio">Nenhum produto encontrado.</p>}
        </div>
        {produto && <Ficha key={produto.id} produto={produto} aoMudar={carregar} />}
      </div>
    </>
  );
}

function Situacao({ produto: { quantidade, estoqueMinimo } }: { produto: Produto }) {
  if (quantidade === 0) return <span className="selo perigo">Esgotado</span>;
  if (quantidade <= estoqueMinimo) return <span className="selo atencao">Repor</span>;
  return <span className="selo">Normal</span>;
}

function Ficha({ produto, aoMudar }: { produto: Produto; aoMudar: () => Promise<unknown> }) {
  const [historico, setHistorico] = useState<Movimentacao[]>([]);
  const [recado, setRecado] = useState<{ texto: string; ruim?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // A chave só muda depois de um pedido aceito: repetir o clique não compra de novo.
  const chave = useRef(crypto.randomUUID());

  useEffect(() => {
    api.movimentacoes(produto.id).then(setHistorico, () => setHistorico([]));
  }, [produto]);

  async function executar(acao: () => Promise<string>) {
    setOcupado(true);
    try {
      setRecado({ texto: await acao() });
    } catch (e) {
      setRecado({ texto: (e as Error).message, ruim: true });
    }
    await aoMudar();
    setOcupado(false);
  }

  function vender(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    void executar(async () => {
      const pedido = await api.comprar(
        {
          cliente: String(dados.get('cliente')),
          itens: [{ produtoId: produto.id, quantidade: Number(dados.get('quantidade')) }],
        },
        chave.current,
      );
      chave.current = crypto.randomUUID();
      return `Pedido ${pedido.id} confirmado: ${reais(pedido.totalCentavos)}.`;
    });
  }

  function darEntrada(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const quantidade = Number(new FormData(e.currentTarget).get('quantidade'));
    void executar(async () => {
      const { quantidade: total } = await api.darEntrada(produto.id, quantidade);
      return `Entrada registrada. Agora são ${total}.`;
    });
  }

  return (
    <aside className="ficha" aria-label={produto.nome}>
      <h2>{produto.nome}</h2>
      <p className="saldo">
        <strong>{produto.quantidade}</strong> em estoque, mínimo de {produto.estoqueMinimo}
      </p>
      <form onSubmit={vender}>
        <label className="cresce">
          Vender para
          <input name="cliente" required minLength={2} maxLength={100} placeholder="Cliente" />
        </label>
        <label>
          Qtd.
          <input name="quantidade" type="number" min={1} max={10000} defaultValue={1} required />
        </label>
        <button type="submit" className="botao forte" disabled={ocupado}>Vender</button>
      </form>
      <form onSubmit={darEntrada}>
        <label className="cresce">
          Dar entrada
          <input name="quantidade" type="number" min={1} max={1000000} defaultValue={10} required />
        </label>
        <button type="submit" className="botao" disabled={ocupado}>Adicionar</button>
      </form>
      {recado && <p className={recado.ruim ? 'erro' : 'certo'} role="status">{recado.texto}</p>}
      <h3>Histórico</h3>
      <ol className="historico">
        {historico.map((m) => (
          <li key={m.id}>
            <span className={`delta ${m.quantidade > 0 ? 'entra' : 'sai'}`}>
              {m.quantidade > 0 ? `+${m.quantidade}` : `−${-m.quantidade}`}
            </span>
            <span>
              {NOME_TIPO[m.tipo]}
              {m.pedidoId && `, pedido ${m.pedidoId}`}
              <small>{m.motivo ? `${m.motivo}, ${quando(m.criadaEm)}` : quando(m.criadaEm)}</small>
            </span>
            <span className="resta">ficou {m.saldo}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
