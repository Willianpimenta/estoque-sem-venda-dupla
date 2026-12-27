import type { Pool, PoolClient } from 'pg';
import { emTransacao } from '../../shared/banco.js';
import { ErroHttp } from '../../shared/erros.js';
import { mudarEstoque } from './estoque.js';
import type {
  EdicaoProduto,
  Entrada,
  FiltrosProduto,
  Movimentacao,
  NovoProduto,
  Produto,
} from './produtos-schema.js';

interface LinhaProduto {
  id: string;
  sku: string;
  nome: string;
  preco_centavos: number;
  quantidade: number;
  estoque_minimo: number;
  criado_em: Date;
}

const paraProduto = (l: LinhaProduto): Produto => ({
  id: Number(l.id),
  sku: l.sku,
  nome: l.nome,
  precoCentavos: l.preco_centavos,
  quantidade: l.quantidade,
  estoqueMinimo: l.estoque_minimo,
  criadoEm: l.criado_em.toISOString(),
});

const VIOLACAO_DE_UNICIDADE = '23505';

export class ProdutosService {
  constructor(private readonly pool: Pool) {}

  async criar(novo: NovoProduto): Promise<Produto> {
    try {
      return await emTransacao(this.pool, async (conexao) => {
        const { rows } = await conexao.query<{ id: string }>(
          `INSERT INTO produtos (sku, nome, preco_centavos, estoque_minimo)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [novo.sku, novo.nome, novo.precoCentavos, novo.estoqueMinimo],
        );
        const id = Number(rows[0]!.id);
        if (novo.quantidade > 0) {
          await mudarEstoque(conexao, {
            produtoId: id,
            quantidade: novo.quantidade,
            tipo: 'entrada',
            motivo: 'Estoque inicial',
          });
        }
        return this.buscar(id, conexao);
      });
    } catch (erro) {
      if ((erro as { code?: string }).code === VIOLACAO_DE_UNICIDADE) {
        throw new ErroHttp(409, 'sku_repetido', `Já existe um produto com o SKU ${novo.sku}.`);
      }
      throw erro;
    }
  }

  async editar(id: number, { nome, precoCentavos, estoqueMinimo }: EdicaoProduto): Promise<Produto> {
    await this.pool.query(
      `UPDATE produtos SET nome = COALESCE($2, nome),
                           preco_centavos = COALESCE($3, preco_centavos),
                           estoque_minimo = COALESCE($4, estoque_minimo)
       WHERE id = $1`,
      [id, nome ?? null, precoCentavos ?? null, estoqueMinimo ?? null],
    );
    return this.buscar(id);
  }

  async darEntrada(id: number, { quantidade, motivo }: Entrada): Promise<Produto> {
    return emTransacao(this.pool, async (conexao) => {
      await mudarEstoque(conexao, { produtoId: id, quantidade, tipo: 'entrada', motivo });
      return this.buscar(id, conexao);
    });
  }

  async buscar(id: number, conexao: Pool | PoolClient = this.pool): Promise<Produto> {
    const { rows } = await conexao.query<LinhaProduto>('SELECT * FROM produtos WHERE id = $1', [id]);
    if (!rows[0]) throw new ErroHttp(404, 'produto_nao_encontrado', 'Produto não encontrado.');
    return paraProduto(rows[0]);
  }

  async listar({ busca, abaixoDoMinimo, pagina, porPagina }: FiltrosProduto) {
    const { rows } = await this.pool.query<LinhaProduto & { total: number }>(
      `SELECT *, count(*) OVER ()::int AS total FROM produtos
       WHERE ($1::text IS NULL OR strpos(lower(nome || ' ' || sku), lower($1)) > 0)
         AND ($2::boolean IS NOT TRUE OR quantidade <= estoque_minimo)
       ORDER BY nome, id LIMIT $3 OFFSET $4`,
      [busca ?? null, abaixoDoMinimo ?? null, porPagina, (pagina - 1) * porPagina],
    );
    return { total: rows[0]?.total ?? 0, itens: rows.map(paraProduto) };
  }

  async movimentacoes(id: number): Promise<Movimentacao[]> {
    await this.buscar(id);
    const { rows } = await this.pool.query(
      'SELECT * FROM movimentacoes WHERE produto_id = $1 ORDER BY id DESC LIMIT 100',
      [id],
    );
    return rows.map((l) => ({
      id: Number(l.id),
      tipo: l.tipo,
      quantidade: l.quantidade,
      saldo: l.saldo,
      pedidoId: l.pedido_id === null ? null : Number(l.pedido_id),
      motivo: l.motivo,
      criadaEm: l.criada_em.toISOString(),
    }));
  }
}
