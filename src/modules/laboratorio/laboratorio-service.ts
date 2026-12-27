import { setTimeout as esperar } from 'node:timers/promises';
import type { Pool, PoolClient } from 'pg';
import { emTransacao } from '../../shared/banco.js';
import { type Disputa, ESTRATEGIAS, type Estrategia, type ResultadoDisputa } from './laboratorio-schema.js';

/** Tempo que uma loja real gastaria entre conferir o estoque e fechar a compra. */
const TRABALHO_MS = 15;

interface Tentativa {
  viu: number | null;
  comprou: boolean;
}
type Comprar = (conexao: PoolClient, id: string) => Promise<Tentativa>;

const lerEstoque = async (conexao: PoolClient, id: string, trava = ''): Promise<number> => {
  const { rows } = await conexao.query(`SELECT quantidade FROM laboratorio WHERE id = $1 ${trava}`, [id]);
  return rows[0].quantidade;
};

const COMPRAR: Record<Estrategia, Comprar> = {
  /** Lê, decide e grava. Parece certo, passa em teste manual e vende o que não tem. */
  async ingenua(conexao, id) {
    const viu = await lerEstoque(conexao, id);
    if (viu < 1) return { viu, comprou: false };
    await esperar(TRABALHO_MS);
    await conexao.query('UPDATE laboratorio SET quantidade = $2 WHERE id = $1', [id, viu - 1]);
    return { viu, comprou: true };
  },

  /** Trava a linha já na leitura. Correto, mas todos esperam na fila inteira. */
  async trava(conexao, id) {
    const viu = await lerEstoque(conexao, id, 'FOR UPDATE');
    if (viu < 1) return { viu, comprou: false };
    await esperar(TRABALHO_MS);
    await conexao.query('UPDATE laboratorio SET quantidade = $2 WHERE id = $1', [id, viu - 1]);
    return { viu, comprou: true };
  },

  /** Confere e baixa no mesmo comando. É o que o sistema usa de verdade. */
  async atomica(conexao, id) {
    await esperar(TRABALHO_MS);
    const { rowCount } = await conexao.query(
      'UPDATE laboratorio SET quantidade = quantidade - 1 WHERE id = $1 AND quantidade >= 1',
      [id],
    );
    return { viu: null, comprou: rowCount === 1 };
  },
};

export class LaboratorioService {
  constructor(private readonly pool: Pool) {}

  /** Roda a mesma disputa com cada estratégia, uma depois da outra. */
  async comparar(disputa: Disputa): Promise<ResultadoDisputa[]> {
    // Abre as conexões antes, para que todos larguem juntos na primeira rodada.
    await Promise.all(Array.from({ length: disputa.compradores }, () => this.pool.query('SELECT pg_sleep(0.02)')));
    const resultados: ResultadoDisputa[] = [];
    for (const estrategia of ESTRATEGIAS) resultados.push(await this.disputar(estrategia, disputa));
    return resultados;
  }

  async disputar(estrategia: Estrategia, { compradores, estoque }: Disputa): Promise<ResultadoDisputa> {
    const { rows } = await this.pool.query('INSERT INTO laboratorio (quantidade) VALUES ($1) RETURNING id', [estoque]);
    const id: string = rows[0].id;
    try {
      const inicio = performance.now();
      const tentativas = await Promise.all(
        Array.from({ length: compradores }, () => emTransacao(this.pool, (c) => COMPRAR[estrategia](c, id))),
      );
      const duracaoMs = Math.round(performance.now() - inicio);
      const fim = await this.pool.query('SELECT quantidade FROM laboratorio WHERE id = $1', [id]);
      const vendidos = tentativas.filter((t) => t.comprou).length;
      return {
        estrategia,
        estoqueInicial: estoque,
        estoqueFinal: fim.rows[0].quantidade,
        vendidos,
        vendidosSemTer: Math.max(0, vendidos - estoque),
        duracaoMs,
        compradores: tentativas.map((t, i) => ({ numero: i + 1, ...t })),
      };
    } finally {
      await this.pool.query('DELETE FROM laboratorio WHERE id = $1', [id]);
    }
  }
}
