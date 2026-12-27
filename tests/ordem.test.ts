import { expect, it } from 'vitest';
import { emOrdemDeTrava } from '../src/modules/pedidos/pedidos-service.js';

it('ordena os itens por produto sem mexer na lista original', () => {
  const itens = [{ produtoId: 9 }, { produtoId: 2 }, { produtoId: 5 }];
  expect(emOrdemDeTrava(itens).map((i) => i.produtoId)).toEqual([2, 5, 9]);
  expect(itens[0]?.produtoId).toBe(9);
});
