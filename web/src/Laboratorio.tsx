import { useState } from 'react';
import { api, type ResultadoDisputa } from './api';

const ESTRATEGIA = {
  ingenua: {
    nome: 'Lê, confere e grava',
    codigo: 'SELECT quantidade ...\nif (quantidade >= 1)\n  UPDATE ... SET quantidade = lida - 1',
    explicacao: 'Todos leem o mesmo número antes de alguém gravar.',
  },
  trava: {
    nome: 'Trava na leitura',
    codigo: 'SELECT quantidade ... FOR UPDATE\nif (quantidade >= 1)\n  UPDATE ... SET quantidade = lida - 1',
    explicacao: 'Correto. Cada pessoa espera a anterior terminar tudo.',
  },
  atomica: {
    nome: 'Confere e baixa juntos',
    codigo: 'UPDATE ...\n   SET quantidade = quantidade - 1\n WHERE quantidade >= 1',
    explicacao: 'Correto. A trava dura só o tempo do comando. É o que este sistema usa.',
  },
};

export function Laboratorio() {
  const [compradores, setCompradores] = useState(20);
  const [estoque, setEstoque] = useState(1);
  const [resultados, setResultados] = useState<ResultadoDisputa[] | null>(null);
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState('');

  async function disputar() {
    setRodando(true);
    setErro('');
    try {
      setResultados(await api.disputar({ compradores, estoque }));
    } catch (e) {
      setErro((e as Error).message);
    }
    setRodando(false);
  }

  return (
    <>
      <header className="cabecalho">
        <div>
          <h1>Laboratório de compras simultâneas</h1>
          <p>A mesma disputa, no mesmo banco, com três jeitos de escrever a venda</p>
        </div>
      </header>
      <form
        className="disputa"
        onSubmit={(e) => {
          e.preventDefault();
          void disputar();
        }}
      >
        <label>
          Pessoas comprando ao mesmo tempo
          <input type="number" min={2} max={50} value={compradores} required onChange={(e) => setCompradores(e.target.valueAsNumber)} />
        </label>
        <label>
          Unidades em estoque
          <input type="number" min={1} max={50} value={estoque} required onChange={(e) => setEstoque(e.target.valueAsNumber)} />
        </label>
        <button type="submit" className="botao forte" disabled={rodando}>
          {rodando ? 'Disputando...' : 'Começar a disputa'}
        </button>
      </form>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="estrategias">
        {(['ingenua', 'trava', 'atomica'] as const).map((e) => (
          <Estrategia key={e} tipo={e} resultado={resultados?.find((r) => r.estrategia === e)} />
        ))}
      </div>
    </>
  );
}

function Estrategia({ tipo, resultado: r }: { tipo: keyof typeof ESTRATEGIA; resultado?: ResultadoDisputa }) {
  const { nome, codigo, explicacao } = ESTRATEGIA[tipo];
  const falhou = r && r.vendidosSemTer > 0;
  let vendas = 0;
  return (
    <section className="estrategia">
      <h2>{nome}</h2>
      <pre>{codigo}</pre>
      <p>{explicacao}</p>
      {r && (
        <>
          <p className={`placar ${falhou ? 'ruim' : 'bom'}`}>
            <strong>{r.vendidos}</strong> {r.vendidos === 1 ? 'vendida' : 'vendidas'} de {r.estoqueInicial} em estoque
          </p>
          <ul className="pessoas" aria-hidden="true">
            {r.compradores.map((c) => {
              if (c.comprou) vendas++;
              const classe = !c.comprou ? 'sem' : vendas > r.estoqueInicial ? 'demais' : 'levou';
              return <li key={c.numero} className={classe} />;
            })}
          </ul>
          <p>
            {falhou
              ? `${r.vendidosSemTer} ${r.vendidosSemTer === 1 ? 'pessoa pagou' : 'pessoas pagaram'} por um produto que não existe.`
              : 'Ninguém comprou o que não existia.'}{' '}
            <span className="tempo">{r.duracaoMs} ms</span>
          </p>
        </>
      )}
    </section>
  );
}
