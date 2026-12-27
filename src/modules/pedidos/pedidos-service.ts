import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { emTransacao } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import { mudarEstoque } from '../produtos/estoque.js';
import type { FiltrosPedido, NovoPedido, Pedido } from './pedidos-schema.js';

const SELECT_PEDIDO = `
  SELECT p.*, json_agg(json_build_object(
           'produtoId', i.produto_id, 'nome', pr.nome,
           'quantidade', i.quantidade, 'precoCentavos', i.preco_centavos
         ) ORDER BY i.produto_id) AS itens
  FROM pedidos p
  JOIN itens_pedido i ON i.pedido_id = p.id
  JOIN produtos pr ON pr.id = i.produto_id`;

interface LinhaPedido {
  id: string;
  cliente: string;
  status: Pedido['status'];
  total_centavos: string;
  itens: Pedido['itens'];
  criado_em: Date;
  cancelado_em: Date | null;
}

const paraPedido = (l: LinhaPedido): Pedido => ({
  id: Number(l.id),
  cliente: l.cliente,
  status: l.status,
  totalCentavos: Number(l.total_centavos),
  itens: l.itens,
  criadoEm: l.criado_em.toISOString(),
  canceladoEm: l.cancelado_em?.toISOString() ?? null,
});

/**
 * Todo mundo trava os produtos na mesma ordem. Sem isso, um pedido com A e B
 * e outro com B e A podem esperar um pelo outro para sempre (deadlock).
 */
export const emOrdemDeTrava = <T extends { produtoId: number }>(itens: T[]): T[] =>
  itens.toSorted((a, b) => a.produtoId - b.produtoId);

const assinar = (pedido: NovoPedido): string =>
  createHash('sha256')
    .update(JSON.stringify([pedido.cliente, emOrdemDeTrava(pedido.itens).map((i) => [i.produtoId, i.quantidade])]))
    .digest('hex');

export class PedidosService {
  constructor(private readonly pool: Pool) {}

  async criar(novo: NovoPedido, chave?: string): Promise<{ pedido: Pedido; repetido: boolean }> {
    return emTransacao(this.pool, async (conexao) => {
      const assinatura = assinar(novo);
      // Se a mesma chave estiver em outra transação aberta, este INSERT espera
      // ela terminar. Por isso dois cliques simultâneos não viram dois pedidos.
      const inserido = await conexao.query<{ id: string }>(
        `INSERT INTO pedidos (cliente, chave_idempotencia, assinatura_corpo) VALUES ($1, $2, $3)
         ON CONFLICT (chave_idempotencia) DO NOTHING RETURNING id`,
        [novo.cliente, chave ?? null, assinatura],
      );
      if (!inserido.rows[0]) {
        return { pedido: await this.pedidoDaChave(conexao, chave!, assinatura), repetido: true };
      }

      const pedidoId = Number(inserido.rows[0].id);
      let total = 0;
      for (const { produtoId, quantidade } of emOrdemDeTrava(novo.itens)) {
        const baixa = await mudarEstoque(conexao, { produtoId, quantidade: -quantidade, tipo: 'venda', pedidoId });
        if (!baixa) throw await this.explicarRecusa(conexao, produtoId, quantidade);
        await conexao.query(
          'INSERT INTO itens_pedido (pedido_id, produto_id, quantidade, preco_centavos) VALUES ($1, $2, $3, $4)',
          [pedidoId, produtoId, quantidade, baixa.precoCentavos],
        );
        total += baixa.precoCentavos * quantidade;
      }
      await conexao.query('UPDATE pedidos SET total_centavos = $2 WHERE id = $1', [pedidoId, total]);
      return { pedido: await this.buscar(pedidoId, conexao), repetido: false };
    });
  }

  async cancelar(id: number): Promise<Pedido> {
    return emTransacao(this.pool, async (conexao) => {
      // A condição no status garante que dois cancelamentos não devolvem em dobro.
      const { rowCount } = await conexao.query(
        `UPDATE pedidos SET status = 'cancelado', cancelado_em = now() WHERE id = $1 AND status = 'confirmado'`,
        [id],
      );
      const pedido = await this.buscar(id, conexao);
      if (rowCount === 0) throw new ErroHttp(409, 'ja_cancelado', 'Este pedido já foi cancelado.');
      for (const { produtoId, quantidade } of emOrdemDeTrava(pedido.itens)) {
        await mudarEstoque(conexao, { produtoId, quantidade, tipo: 'cancelamento', pedidoId: id });
      }
      return pedido;
    });
  }

  async buscar(id: number, conexao: Pool | PoolClient = this.pool): Promise<Pedido> {
    const { rows } = await conexao.query<LinhaPedido>(`${SELECT_PEDIDO} WHERE p.id = $1 GROUP BY p.id`, [id]);
    if (!rows[0]) throw new ErroHttp(404, 'pedido_nao_encontrado', 'Pedido não encontrado.');
    return paraPedido(rows[0]);
  }

  async listar({ pagina, porPagina }: FiltrosPedido): Promise<{ total: number; itens: Pedido[] }> {
    const [contagem, lista] = await Promise.all([
      this.pool.query<{ total: number }>('SELECT count(*)::int AS total FROM pedidos'),
      this.pool.query<LinhaPedido>(`${SELECT_PEDIDO} GROUP BY p.id ORDER BY p.id DESC LIMIT $1 OFFSET $2`, [
        porPagina,
        (pagina - 1) * porPagina,
      ]),
    ]);
    return { total: contagem.rows[0]!.total, itens: lista.rows.map(paraPedido) };
  }

  private async pedidoDaChave(conexao: PoolClient, chave: string, assinatura: string): Promise<Pedido> {
    const { rows } = await conexao.query<{ id: string; assinatura_corpo: string }>(
      'SELECT id, assinatura_corpo FROM pedidos WHERE chave_idempotencia = $1',
      [chave],
    );
    if (rows[0]!.assinatura_corpo !== assinatura) {
      throw new ErroHttp(422, 'chave_reutilizada', 'Esta Idempotency-Key já foi usada em um pedido diferente.');
    }
    return this.buscar(Number(rows[0]!.id), conexao);
  }

  private async explicarRecusa(conexao: PoolClient, produtoId: number, pedida: number): Promise<ErroHttp> {
    const { rows } = await conexao.query<{ nome: string; quantidade: number }>(
      'SELECT nome, quantidade FROM produtos WHERE id = $1',
      [produtoId],
    );
    const produto = rows[0];
    if (!produto) return new ErroHttp(404, 'produto_nao_encontrado', `O produto ${produtoId} não existe.`);
    return new ErroHttp(
      409,
      'estoque_insuficiente',
      produto.quantidade === 0
        ? `${produto.nome} acabou de esgotar.`
        : `Só há ${produto.quantidade} de ${produto.nome}.`,
      { produtoId, pedida, disponivel: produto.quantidade },
    );
  }
}
