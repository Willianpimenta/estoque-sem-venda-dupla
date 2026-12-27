import { useCallback, useEffect, useState } from 'react';
import { api, type Pedido, quando, reais } from './api';

export function Pedidos() {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    try {
      setPedidos((await api.pedidos()).itens);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);
  useEffect(() => void carregar(), [carregar]);

  async function cancelar(id: number) {
    setErro('');
    try {
      await api.cancelar(id);
    } catch (e) {
      setErro((e as Error).message);
    }
    await carregar();
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Pedidos</h1>
          <p>Cancelar um pedido devolve os itens ao estoque</p>
        </div>
      </header>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="rolagem">
        <table>
          <thead>
            <tr>
              <th className="numero">Nº</th>
              <th>Cliente</th>
              <th>Itens</th>
              <th className="numero">Total</th>
              <th>Quando</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {pedidos?.map((p) => (
              <tr key={p.id}>
                <td className="numero">{p.id}</td>
                <td>{p.cliente}</td>
                <td>{p.itens.map((i) => `${i.quantidade} × ${i.nome}`).join(', ')}</td>
                <td className="numero">{reais(p.totalCentavos)}</td>
                <td>{quando(p.criadoEm)}</td>
                <td>
                  {p.status === 'cancelado' ? (
                    <span className="selo">Cancelado</span>
                  ) : (
                    <button type="button" className="botao pequeno" onClick={() => cancelar(p.id)}>
                      Cancelar pedido
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {pedidos?.length === 0 && <p className="vazio">Nenhum pedido ainda. Venda um produto na tela de estoque.</p>}
      </div>
    </>
  );
}
