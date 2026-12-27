import pg from 'pg';
import request from 'supertest';
import { criarApp } from '../src/app.js';
import { criarPool, migrar } from '../src/shared/banco.js';

/** Cria um banco limpo só para o arquivo de teste. */
export async function bancoDeTeste(nome: string) {
  const base = process.env.TEST_DATABASE_URL ?? 'postgres://estoque:estoque@localhost:5432/estoque';
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${nome} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${nome}`);
  await admin.end();
  const url = new URL(base);
  url.pathname = `/${nome}`;
  const pool = criarPool(url.toString());
  await migrar(pool);
  return pool;
}

export const limpar = (pool: pg.Pool) =>
  pool.query('TRUNCATE produtos, pedidos, itens_pedido, movimentacoes, laboratorio RESTART IDENTITY');

/** Atalhos para montar cenários pela própria API. */
export function cliente(pool: pg.Pool) {
  const api = request(criarApp(pool));
  let sequencia = 0;
  return {
    api,
    async produto(quantidade: number, precoCentavos = 1000): Promise<number> {
      const r = await api
        .post('/api/produtos')
        .send({ sku: `SKU-${++sequencia}`, nome: `Produto ${sequencia}`, precoCentavos, quantidade });
      return r.body.id;
    },
    comprar(itens: Array<[produtoId: number, quantidade: number]>, chave?: string) {
      const pedido = api.post('/api/pedidos');
      if (chave) pedido.set('Idempotency-Key', chave);
      return pedido.send({
        cliente: 'Cliente Teste',
        itens: itens.map(([produtoId, quantidade]) => ({ produtoId, quantidade })),
      });
    },
    async estoque(id: number): Promise<number> {
      return (await api.get(`/api/produtos/${id}`)).body.quantidade;
    },
  };
}

/** Produtos cuja quantidade não bate com a soma das movimentações. Tem que ser sempre vazio. */
export async function divergencias(pool: pg.Pool) {
  const { rows } = await pool.query(
    `SELECT p.id FROM produtos p LEFT JOIN movimentacoes m ON m.produto_id = p.id
     GROUP BY p.id HAVING p.quantidade <> COALESCE(sum(m.quantidade), 0)`,
  );
  return rows;
}
