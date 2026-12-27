import { z } from 'zod';
import { disputaSchema, resultadoDisputaSchema } from './modules/laboratorio/laboratorio-schema.js';
import { filtrosPedidoSchema, novoPedidoSchema, pedidoSchema } from './modules/pedidos/pedidos-schema.js';
import {
  edicaoProdutoSchema,
  entradaSchema,
  filtrosProdutoSchema,
  movimentacaoSchema,
  novoProdutoSchema,
  produtoSchema,
} from './modules/produtos/produtos-schema.js';

const esquema = (s: z.ZodType, io: 'input' | 'output' = 'output') => {
  const { $schema, ...resto } = z.toJSONSchema(s, { io });
  return resto;
};
const json = (schema: object) => ({ content: { 'application/json': { schema } } });
const ref = (nome: string) => ({ $ref: `#/components/schemas/${nome}` });
const corpo = (nome: string) => ({ required: true, ...json(ref(nome)) });
const ok = (nome: string, description = 'Sucesso') => ({ description, ...json(ref(nome)) });
const erro = (description: string) => ({ description, ...json(ref('Erro')) });
const lista = (nome: string) => ({ description: 'Lista', ...json({ type: 'array', items: ref(nome) }) });
const pagina = (nome: string) => ({
  description: 'Página',
  ...json({ type: 'object', properties: { total: { type: 'integer' }, itens: { type: 'array', items: ref(nome) } } }),
});
const consulta = (s: z.ZodType) =>
  Object.entries(esquema(s, 'input').properties ?? {}).map(([name, schema]) => ({ name, in: 'query', schema }));

const id = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };

/** Gerado dos mesmos esquemas Zod que validam a entrada, então não fica desatualizado. */
export const documentoOpenApi = {
  openapi: '3.1.0',
  info: {
    title: 'Estoque sem venda dupla',
    version: '1.0.0',
    description: 'Produtos, pedidos e movimentações, com baixa de estoque segura contra compras simultâneas.',
  },
  servers: [{ url: '/api' }],
  paths: {
    '/produtos': {
      post: {
        summary: 'Cadastra um produto',
        requestBody: corpo('NovoProduto'),
        responses: { 201: ok('Produto'), 400: erro('Dados inválidos'), 409: erro('SKU repetido') },
      },
      get: { summary: 'Lista produtos', parameters: consulta(filtrosProdutoSchema), responses: { 200: pagina('Produto') } },
    },
    '/produtos/{id}': {
      get: { summary: 'Detalhe', parameters: [id], responses: { 200: ok('Produto'), 404: erro('Não encontrado') } },
      patch: {
        summary: 'Edita nome, preço ou estoque mínimo',
        parameters: [id],
        requestBody: corpo('EdicaoProduto'),
        responses: { 200: ok('Produto'), 400: erro('Dados inválidos'), 404: erro('Não encontrado') },
      },
    },
    '/produtos/{id}/entradas': {
      post: {
        summary: 'Dá entrada no estoque',
        parameters: [id],
        requestBody: corpo('Entrada'),
        responses: { 201: ok('Produto'), 404: erro('Não encontrado') },
      },
    },
    '/produtos/{id}/movimentacoes': {
      get: { summary: 'Histórico do produto', parameters: [id], responses: { 200: lista('Movimentacao') } },
    },
    '/pedidos': {
      post: {
        summary: 'Compra um ou mais produtos (tudo ou nada)',
        parameters: [
          {
            name: 'Idempotency-Key',
            in: 'header',
            description: 'Repetir a chamada com a mesma chave devolve o mesmo pedido.',
            schema: { type: 'string', minLength: 8, maxLength: 100 },
          },
        ],
        requestBody: corpo('NovoPedido'),
        responses: {
          201: ok('Pedido', 'Pedido criado'),
          200: ok('Pedido', 'Pedido que já existia com esta chave'),
          409: erro('Estoque insuficiente'),
          422: erro('Chave usada em outro pedido'),
        },
      },
      get: { summary: 'Lista pedidos', parameters: consulta(filtrosPedidoSchema), responses: { 200: pagina('Pedido') } },
    },
    '/pedidos/{id}': {
      get: { summary: 'Detalhe', parameters: [id], responses: { 200: ok('Pedido'), 404: erro('Não encontrado') } },
    },
    '/pedidos/{id}/cancelar': {
      post: {
        summary: 'Cancela e devolve os itens ao estoque',
        parameters: [id],
        responses: { 200: ok('Pedido'), 404: erro('Não encontrado'), 409: erro('Já cancelado') },
      },
    },
    '/laboratorio': {
      post: {
        summary: 'Compara três formas de vender com compras simultâneas',
        requestBody: corpo('Disputa'),
        responses: { 200: lista('ResultadoDisputa') },
      },
    },
  },
  components: {
    schemas: {
      NovoProduto: esquema(novoProdutoSchema, 'input'),
      EdicaoProduto: esquema(edicaoProdutoSchema, 'input'),
      Entrada: esquema(entradaSchema, 'input'),
      Produto: esquema(produtoSchema),
      Movimentacao: esquema(movimentacaoSchema),
      NovoPedido: esquema(novoPedidoSchema, 'input'),
      Pedido: esquema(pedidoSchema),
      Disputa: esquema(disputaSchema, 'input'),
      ResultadoDisputa: esquema(resultadoDisputaSchema),
      Erro: {
        type: 'object',
        required: ['codigo', 'mensagem'],
        properties: { codigo: { type: 'string' }, mensagem: { type: 'string' } },
      },
    },
  },
};
