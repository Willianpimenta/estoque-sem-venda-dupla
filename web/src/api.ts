import type { Disputa, ResultadoDisputa } from '../../src/modules/laboratorio/laboratorio-schema';
import type { NovoPedido, Pedido } from '../../src/modules/pedidos/pedidos-schema';
import type { Movimentacao, Produto } from '../../src/modules/produtos/produtos-schema';

export type { Movimentacao, Pedido, Produto, ResultadoDisputa };

interface Pagina<T> {
  total: number;
  itens: T[];
}

async function pedir<T>(caminho: string, corpo?: unknown, cabecalhos?: Record<string, string>): Promise<T> {
  const resposta = await fetch(`/api${caminho}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: corpo === undefined ? undefined : { 'Content-Type': 'application/json', ...cabecalhos },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new Error(dados?.mensagem ?? 'Não foi possível falar com o servidor.');
  return dados as T;
}

export const api = {
  produtos: (busca: string) =>
    pedir<Pagina<Produto>>(`/produtos?porPagina=100&busca=${encodeURIComponent(busca)}`),
  movimentacoes: (id: number) => pedir<Movimentacao[]>(`/produtos/${id}/movimentacoes`),
  darEntrada: (id: number, quantidade: number) =>
    pedir<Produto>(`/produtos/${id}/entradas`, { quantidade, motivo: 'Entrada pelo painel' }),
  comprar: (pedido: NovoPedido, chave: string) => pedir<Pedido>('/pedidos', pedido, { 'Idempotency-Key': chave }),
  pedidos: () => pedir<Pagina<Pedido>>('/pedidos?porPagina=50'),
  cancelar: (id: number) => pedir<Pedido>(`/pedidos/${id}/cancelar`, {}),
  disputar: (disputa: Disputa) => pedir<ResultadoDisputa[]>('/laboratorio', disputa),
};

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
