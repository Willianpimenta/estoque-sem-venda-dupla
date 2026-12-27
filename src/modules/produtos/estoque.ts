import type { PoolClient } from 'pg';
import type { Movimentacao } from './produtos-schema.js';

interface Mudanca {
  produtoId: number;
  /** Positivo entra, negativo sai. */
  quantidade: number;
  tipo: Movimentacao['tipo'];
  pedidoId?: number;
  motivo?: string;
}

export interface EstoqueAlterado {
  precoCentavos: number;
  saldo: number;
}

/**
 * Único lugar do sistema que muda a quantidade de um produto.
 *
 * A condição e a baixa acontecem no mesmo UPDATE. O Postgres trava a linha, e
 * quem chega depois espera e reavalia `quantidade + $2 >= 0` já com o valor
 * novo. Não existe intervalo entre "ver se tem" e "tirar do estoque".
 *
 * Devolve null quando o produto não existe ou não tem unidades suficientes.
 */
export async function mudarEstoque(conexao: PoolClient, m: Mudanca): Promise<EstoqueAlterado | null> {
  const { rows } = await conexao.query<{ quantidade: number; preco_centavos: number }>(
    `UPDATE produtos SET quantidade = quantidade + $2
     WHERE id = $1 AND quantidade + $2 >= 0
     RETURNING quantidade, preco_centavos`,
    [m.produtoId, m.quantidade],
  );
  const linha = rows[0];
  if (!linha) return null;
  await conexao.query(
    `INSERT INTO movimentacoes (produto_id, tipo, quantidade, saldo, pedido_id, motivo)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [m.produtoId, m.tipo, m.quantidade, linha.quantidade, m.pedidoId ?? null, m.motivo ?? null],
  );
  return { precoCentavos: linha.preco_centavos, saldo: linha.quantidade };
}
