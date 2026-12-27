import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LaboratorioService } from '../src/modules/laboratorio/laboratorio-service.js';
import { bancoDeTeste, cliente, divergencias, limpar } from './ajuda.js';

let pool: Pool;
beforeAll(async () => {
  pool = await bancoDeTeste('estoque_teste_concorrencia');
});
beforeEach(() => limpar(pool));
afterEach(async () => expect(await divergencias(pool)).toEqual([]));
afterAll(() => pool.end());

const contar = (respostas: Array<{ status: number }>, status: number) =>
  respostas.filter((r) => r.status === status).length;
const vezes = <T>(n: number, fn: (i: number) => T) => Array.from({ length: n }, (_, i) => fn(i));

describe('compras simultâneas', () => {
  it('duas pessoas, uma unidade: só uma leva', async () => {
    const { produto, comprar, estoque } = cliente(pool);
    const id = await produto(1);
    const respostas = await Promise.all([comprar([[id, 1]]), comprar([[id, 1]])]);
    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await estoque(id)).toBe(0);
  });

  it('cinquenta pessoas, dez unidades: exatamente dez levam', async () => {
    const { produto, comprar, estoque } = cliente(pool);
    const id = await produto(10);
    const respostas = await Promise.all(vezes(50, () => comprar([[id, 1]])));
    expect(contar(respostas, 201)).toBe(10);
    expect(contar(respostas, 409)).toBe(40);
    expect(await estoque(id)).toBe(0);
  });

  it('pedidos com os mesmos produtos em ordem trocada não travam um ao outro', async () => {
    const { produto, comprar, estoque } = cliente(pool);
    const [a, b] = [await produto(100), await produto(100)];
    const respostas = await Promise.all(
      vezes(40, (i) => comprar(i % 2 ? [[a, 1], [b, 1]] : [[b, 1], [a, 1]])),
    );
    expect(contar(respostas, 201)).toBe(40);
    expect([await estoque(a), await estoque(b)]).toEqual([60, 60]);
  });

  it('vendas e entradas ao mesmo tempo não se perdem', async () => {
    const { api, produto, comprar, estoque } = cliente(pool);
    const id = await produto(20);
    await Promise.all([
      ...vezes(20, () => comprar([[id, 1]])),
      ...vezes(10, () => api.post(`/api/produtos/${id}/entradas`).send({ quantidade: 5 })),
    ]);
    expect(await estoque(id)).toBe(50);
  });
});

describe('cliques repetidos', () => {
  it('dez envios simultâneos com a mesma chave viram um pedido só', async () => {
    const { produto, comprar, estoque } = cliente(pool);
    const id = await produto(10);
    const respostas = await Promise.all(vezes(10, () => comprar([[id, 1]], 'clique-duplo-1')));
    expect(contar(respostas, 201)).toBe(1);
    expect(contar(respostas, 200)).toBe(9);
    expect(new Set(respostas.map((r) => r.body.id)).size).toBe(1);
    expect(await estoque(id)).toBe(9);
  });

  it('dez cancelamentos simultâneos devolvem o estoque uma vez', async () => {
    const { api, produto, comprar, estoque } = cliente(pool);
    const id = await produto(5);
    const pedido = (await comprar([[id, 3]])).body.id;
    const respostas = await Promise.all(vezes(10, () => api.post(`/api/pedidos/${pedido}/cancelar`)));
    expect(contar(respostas, 200)).toBe(1);
    expect(contar(respostas, 409)).toBe(9);
    expect(await estoque(id)).toBe(5);
  });
});

describe('laboratório', () => {
  it('mostra a falha na versão ingênua e a correção nas outras', async () => {
    const [ingenua, trava, atomica] = await new LaboratorioService(pool).comparar({ compradores: 15, estoque: 1 });
    expect(ingenua!.vendidosSemTer).toBeGreaterThan(0);
    for (const segura of [trava!, atomica!]) {
      expect(segura).toMatchObject({ vendidos: 1, vendidosSemTer: 0, estoqueFinal: 0 });
    }
  });
});
