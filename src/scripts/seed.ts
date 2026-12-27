import { carregarConfig } from '../config.js';
import { PedidosService } from '../modules/pedidos/pedidos-service.js';
import { ProdutosService } from '../modules/produtos/produtos-service.js';
import { criarPool, migrar } from '../shared/banco.js';

const pool = criarPool(carregarConfig().DATABASE_URL);
await migrar(pool);
const produtos = new ProdutosService(pool);
const pedidos = new PedidosService(pool);

const CATALOGO: Array<[sku: string, nome: string, preco: number, quantidade: number, minimo: number]> = [
  ['CEL-IP17-256', 'iPhone 17 256 GB', 799900, 1, 3],
  ['NOT-AIR-13', 'Notebook Air 13"', 989900, 6, 2],
  ['FON-BT-PRO', 'Fone Bluetooth Pro', 89900, 42, 10],
  ['TEC-MEC-ABNT', 'Teclado mecânico ABNT2', 34990, 18, 8],
  ['MOU-SF-01', 'Mouse sem fio', 12990, 7, 10],
  ['MON-27-4K', 'Monitor 27" 4K', 219900, 9, 4],
  ['CAB-USBC-2M', 'Cabo USB-C 2 m', 4990, 130, 40],
  ['WEB-FHD', 'Webcam Full HD', 24990, 3, 5],
];
const ids: number[] = [];
for (const [sku, nome, precoCentavos, quantidade, estoqueMinimo] of CATALOGO) {
  ids.push((await produtos.criar({ sku, nome, precoCentavos, quantidade, estoqueMinimo })).id);
}
const [, notebook, fone, teclado, mouse, , cabo] = ids as [number, number, number, number, number, number, number];
await pedidos.criar({ cliente: 'Lia Fontes', itens: [{ produtoId: notebook, quantidade: 1 }, { produtoId: mouse, quantidade: 1 }] });
await pedidos.criar({ cliente: 'Rui Tavares', itens: [{ produtoId: fone, quantidade: 2 }] });
const { pedido } = await pedidos.criar({ cliente: 'Escola Horizonte', itens: [{ produtoId: teclado, quantidade: 10 }, { produtoId: cabo, quantidade: 20 }] });
await pedidos.cancelar(pedido.id);
await produtos.darEntrada(mouse, { quantidade: 2, motivo: 'Reposição do fornecedor' });
await pedidos.criar({ cliente: 'Nina Alves', itens: [{ produtoId: cabo, quantidade: 3 }] });
console.log(`${ids.length} produtos e 4 pedidos criados`);
await pool.end();
