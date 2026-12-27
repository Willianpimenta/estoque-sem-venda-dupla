import { Router } from 'express';
import { idSchema } from '../../shared/id.js';
import {
  edicaoProdutoSchema,
  entradaSchema,
  filtrosProdutoSchema,
  novoProdutoSchema,
} from './produtos-schema.js';
import type { ProdutosService } from './produtos-service.js';

export function rotasProdutos(servico: ProdutosService): Router {
  const rotas = Router();
  rotas.post('/produtos', async (req, res) => {
    res.status(201).json(await servico.criar(novoProdutoSchema.parse(req.body)));
  });
  rotas.get('/produtos', async (req, res) => {
    res.json(await servico.listar(filtrosProdutoSchema.parse(req.query)));
  });
  rotas.get('/produtos/:id', async (req, res) => {
    res.json(await servico.buscar(idSchema.parse(req.params).id));
  });
  rotas.patch('/produtos/:id', async (req, res) => {
    res.json(await servico.editar(idSchema.parse(req.params).id, edicaoProdutoSchema.parse(req.body)));
  });
  rotas.post('/produtos/:id/entradas', async (req, res) => {
    res.status(201).json(await servico.darEntrada(idSchema.parse(req.params).id, entradaSchema.parse(req.body)));
  });
  rotas.get('/produtos/:id/movimentacoes', async (req, res) => {
    res.json(await servico.movimentacoes(idSchema.parse(req.params).id));
  });
  return rotas;
}
