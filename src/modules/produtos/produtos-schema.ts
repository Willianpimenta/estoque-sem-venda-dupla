import { z } from 'zod';

const inteiro = z.number().int().max(1_000_000_000);

export const novoProdutoSchema = z.object({
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,30}$/, 'use letras, números e hífen'),
  nome: z.string().trim().min(2).max(120),
  precoCentavos: inteiro.min(0),
  quantidade: inteiro.min(0).default(0),
  estoqueMinimo: inteiro.min(0).default(0),
});

/** Quantidade fica de fora de propósito: ela só muda por entrada, venda ou cancelamento. */
export const edicaoProdutoSchema = z
  .strictObject({
    nome: z.string().trim().min(2).max(120),
    precoCentavos: inteiro.min(0),
    estoqueMinimo: inteiro.min(0),
  })
  .partial()
  .refine((c) => Object.keys(c).length > 0, 'envie ao menos um campo');

export const entradaSchema = z.object({
  quantidade: inteiro.min(1),
  motivo: z.string().trim().max(200).optional(),
});

export const filtrosProdutoSchema = z.object({
  busca: z.string().trim().max(100).optional(),
  abaixoDoMinimo: z.stringbool().optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
});

export const produtoSchema = z.object({
  id: z.number().int(),
  sku: z.string(),
  nome: z.string(),
  precoCentavos: z.number().int(),
  quantidade: z.number().int(),
  estoqueMinimo: z.number().int(),
  criadoEm: z.string(),
});

export const movimentacaoSchema = z.object({
  id: z.number().int(),
  tipo: z.enum(['entrada', 'venda', 'cancelamento']),
  quantidade: z.number().int(),
  saldo: z.number().int(),
  pedidoId: z.number().int().nullable(),
  motivo: z.string().nullable(),
  criadaEm: z.string(),
});

export type NovoProduto = z.infer<typeof novoProdutoSchema>;
export type EdicaoProduto = z.infer<typeof edicaoProdutoSchema>;
export type Entrada = z.infer<typeof entradaSchema>;
export type FiltrosProduto = z.infer<typeof filtrosProdutoSchema>;
export type Produto = z.infer<typeof produtoSchema>;
export type Movimentacao = z.infer<typeof movimentacaoSchema>;
