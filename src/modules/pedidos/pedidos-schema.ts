import { z } from 'zod';

export const novoPedidoSchema = z.object({
  cliente: z.string().trim().min(2).max(100),
  itens: z
    .array(z.object({ produtoId: z.number().int().positive(), quantidade: z.number().int().min(1).max(10_000) }))
    .min(1)
    .max(50)
    .refine((itens) => new Set(itens.map((i) => i.produtoId)).size === itens.length, 'produto repetido no pedido'),
});

export const chaveIdempotenciaSchema = z.string().trim().min(8).max(100).optional();

export const filtrosPedidoSchema = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
});

export const pedidoSchema = z.object({
  id: z.number().int(),
  cliente: z.string(),
  status: z.enum(['confirmado', 'cancelado']),
  totalCentavos: z.number().int(),
  itens: z.array(
    z.object({
      produtoId: z.number().int(),
      nome: z.string(),
      quantidade: z.number().int(),
      precoCentavos: z.number().int(),
    }),
  ),
  criadoEm: z.string(),
  canceladoEm: z.string().nullable(),
});

export type NovoPedido = z.infer<typeof novoPedidoSchema>;
export type FiltrosPedido = z.infer<typeof filtrosPedidoSchema>;
export type Pedido = z.infer<typeof pedidoSchema>;
