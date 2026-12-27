import { z } from 'zod';

export const ESTRATEGIAS = ['ingenua', 'trava', 'atomica'] as const;

export const disputaSchema = z.object({
  compradores: z.number().int().min(2).max(50).default(20),
  estoque: z.number().int().min(1).max(50).default(1),
});

export const resultadoDisputaSchema = z.object({
  estrategia: z.enum(ESTRATEGIAS),
  estoqueInicial: z.number().int(),
  estoqueFinal: z.number().int(),
  vendidos: z.number().int(),
  vendidosSemTer: z.number().int(),
  duracaoMs: z.number(),
  compradores: z.array(z.object({ numero: z.number().int(), viu: z.number().int().nullable(), comprou: z.boolean() })),
});

export type Estrategia = (typeof ESTRATEGIAS)[number];
export type Disputa = z.infer<typeof disputaSchema>;
export type ResultadoDisputa = z.infer<typeof resultadoDisputaSchema>;
