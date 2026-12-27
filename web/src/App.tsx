import { useState } from 'react';
import { Estoque } from './Estoque';
import { Laboratorio } from './Laboratorio';
import { Pedidos } from './Pedidos';

const TELAS = { estoque: 'Estoque', pedidos: 'Pedidos', laboratorio: 'Laboratório' } as const;
type Tela = keyof typeof TELAS;

const telaDoEndereco = (): Tela => {
  const nome = location.hash.slice(1);
  return nome in TELAS ? (nome as Tela) : 'estoque';
};

export function App() {
  const [tela, setTela] = useState<Tela>(telaDoEndereco);

  return (
    <div className="pagina">
      <nav className="lateral" aria-label="Principal">
        <p className="marca">
          <img src="/icone.svg" alt="" width="30" height="30" /> Estoque
        </p>
        {(Object.keys(TELAS) as Tela[]).map((t) => (
          <a key={t} href={`#${t}`} aria-current={tela === t ? 'page' : undefined} onClick={() => setTela(t)}>
            {TELAS[t]}
          </a>
        ))}
        <a className="docs" href="/docs/">
          Documentação da API
        </a>
      </nav>
      <main>
        {tela === 'estoque' && <Estoque />}
        {tela === 'pedidos' && <Pedidos />}
        {tela === 'laboratorio' && <Laboratorio />}
      </main>
    </div>
  );
}
