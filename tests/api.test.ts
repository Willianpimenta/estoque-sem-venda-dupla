import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bancoDeTeste, cliente, divergencias, limpar } from './ajuda.js';

let pool: Pool;
beforeAll(async () => {
  pool = await bancoDeTeste('estoque_teste_api');
});
beforeEach(() => limpar(pool));
afterEach(async () => expect(await divergencias(pool)).toEqual([]));
afterAll(() => pool.end());

describe('pedido é tudo ou nada', () => {
  it('se um item falta, o outro volta para o estoque', async () => {
    const { api, produto, comprar, estoque } = cliente(pool);
    const [tem, falta] = [await produto(5), await produto(1)];
    const r = await comprar([[tem, 2], [falta, 2]]);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ codigo: 'estoque_insuficiente', produtoId: falta, pedida: 2, disponivel: 1 });
    expect(await estoque(tem)).toBe(5);
    expect((await api.get('/api/pedidos')).body.total).toBe(0);
  });

  it('se o banco falha ao registrar o pedido, o estoque não muda', async () => {
    const { api, produto, comprar, estoque } = cliente(pool);
    const id = await produto(5);
    // Falha provocada depois da baixa, exatamente no registro do item.
    await pool.query(`
      CREATE FUNCTION falhar() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'falha simulada'; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER falha BEFORE INSERT ON itens_pedido EXECUTE FUNCTION falhar();`);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect((await comprar([[id, 2]])).status).toBe(500);
    } finally {
      erro.mockRestore();
      await pool.query('DROP TRIGGER falha ON itens_pedido; DROP FUNCTION falhar();');
    }
    expect(await estoque(id)).toBe(5);
    expect((await api.get(`/api/produtos/${id}/movimentacoes`)).body).toHaveLength(1);
  });

  it('calcula o total e guarda o preço do momento da compra', async () => {
    const { api, produto, comprar } = cliente(pool);
    const [a, b] = [await produto(5, 1990), await produto(5, 500)];
    const { body } = await comprar([[a, 2], [b, 3]]);
    expect(body.totalCentavos).toBe(5480);
    await api.patch(`/api/produtos/${a}`).send({ precoCentavos: 9999 });
    const depois = (await api.get(`/api/pedidos/${body.id}`)).body;
    expect(depois.itens[0].precoCentavos).toBe(1990);
  });
});

describe('Idempotency-Key', () => {
  it('libera a chave quando a primeira tentativa falhou', async () => {
    const { api, produto, comprar } = cliente(pool);
    const id = await produto(0);
    expect((await comprar([[id, 1]], 'tentativa-1')).status).toBe(409);
    await api.post(`/api/produtos/${id}/entradas`).send({ quantidade: 1 });
    expect((await comprar([[id, 1]], 'tentativa-1')).status).toBe(201);
  });

  it('recusa a mesma chave em um pedido diferente', async () => {
    const { produto, comprar } = cliente(pool);
    const id = await produto(5);
    await comprar([[id, 1]], 'chave-fixa');
    expect((await comprar([[id, 2]], 'chave-fixa')).status).toBe(422);
  });
});

describe('produtos', () => {
  it('registra cada mudança no histórico', async () => {
    const { api, produto, comprar } = cliente(pool);
    const id = await produto(10);
    const pedido = (await comprar([[id, 4]])).body.id;
    await api.post(`/api/pedidos/${pedido}/cancelar`);
    await api.post(`/api/produtos/${id}/entradas`).send({ quantidade: 2, motivo: 'Reposição' });
    const { body } = await api.get(`/api/produtos/${id}/movimentacoes`);
    expect(body.map((m: any) => [m.tipo, m.quantidade, m.saldo])).toEqual([
      ['entrada', 2, 12],
      ['cancelamento', 4, 10],
      ['venda', -4, 6],
      ['entrada', 10, 10],
    ]);
  });

  it('não deixa mudar a quantidade direto', async () => {
    const { api, produto } = cliente(pool);
    const id = await produto(10);
    expect((await api.patch(`/api/produtos/${id}`).send({ quantidade: 99 })).status).toBe(400);
  });

  it('recusa SKU repetido, dados inválidos e id inexistente', async () => {
    const { api } = cliente(pool);
    const novo = { sku: 'abc-1', nome: 'Caneta', precoCentavos: 200 };
    expect((await api.post('/api/produtos').send(novo)).body.sku).toBe('ABC-1');
    expect((await api.post('/api/produtos').send(novo)).status).toBe(409);
    expect((await api.post('/api/produtos').send({ ...novo, precoCentavos: 1.5 })).status).toBe(400);
    expect((await api.post('/api/produtos/999/entradas').send({ quantidade: 1 })).status).toBe(404);
    expect((await api.get('/api/pedidos/999')).status).toBe(404);
  });

  it('busca por nome e filtra o que está abaixo do mínimo', async () => {
    const { api } = cliente(pool);
    await api.post('/api/produtos').send({ sku: 'MOUSE', nome: 'Mouse', precoCentavos: 1, quantidade: 2, estoqueMinimo: 5 });
    await api.post('/api/produtos').send({ sku: 'CABO', nome: 'Cabo', precoCentavos: 1, quantidade: 50, estoqueMinimo: 5 });
    const nomes = async (q: string) => (await api.get(`/api/produtos?${q}`)).body.itens.map((p: any) => p.nome);
    expect(await nomes('busca=mou')).toEqual(['Mouse']);
    expect(await nomes('abaixoDoMinimo=true')).toEqual(['Mouse']);
    expect(await nomes('abaixoDoMinimo=false')).toEqual(['Cabo', 'Mouse']);
  });
});

it('recusa pedido vazio ou com produto repetido', async () => {
  const { produto, comprar } = cliente(pool);
  const id = await produto(5);
  expect((await comprar([])).status).toBe(400);
  expect((await comprar([[id, 1], [id, 1]])).status).toBe(400);
});

it('publica a documentação', async () => {
  const { api } = cliente(pool);
  expect(Object.keys((await api.get('/openapi.json')).body.paths)).toContain('/pedidos/{id}/cancelar');
});
