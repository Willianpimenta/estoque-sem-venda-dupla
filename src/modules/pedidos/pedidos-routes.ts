import { Router } from 'express';
import { idSchema } from '../../shared/id.js';
import { chaveIdempotenciaSchema, filtrosPedidoSchema, novoPedidoSchema } from './pedidos-schema.js';
import type { PedidosService } from './pedidos-service.js';

export function rotasPedidos(servico: PedidosService): Router {
  const rotas = Router();
  rotas.post('/pedidos', async (req, res) => {
    const chave = chaveIdempotenciaSchema.parse(req.get('Idempotency-Key'));
    const { pedido, repetido } = await servico.criar(novoPedidoSchema.parse(req.body), chave);
    res.status(repetido ? 200 : 201).json(pedido);
  });
  rotas.get('/pedidos', async (req, res) => {
    res.json(await servico.listar(filtrosPedidoSchema.parse(req.query)));
  });
  rotas.get('/pedidos/:id', async (req, res) => {
    res.json(await servico.buscar(idSchema.parse(req.params).id));
  });
  rotas.post('/pedidos/:id/cancelar', async (req, res) => {
    res.json(await servico.cancelar(idSchema.parse(req.params).id));
  });
  return rotas;
}
