import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import type { Pool } from 'pg';
import swaggerUi from 'swagger-ui-express';
import { disputaSchema } from './modules/laboratorio/laboratorio-schema.js';
import { LaboratorioService } from './modules/laboratorio/laboratorio-service.js';
import { rotasPedidos } from './modules/pedidos/pedidos-routes.js';
import { PedidosService } from './modules/pedidos/pedidos-service.js';
import { rotasProdutos } from './modules/produtos/produtos-routes.js';
import { ProdutosService } from './modules/produtos/produtos-service.js';
import { documentoOpenApi } from './openapi.js';
import { ErroHttp, tratarErros } from './shared/erros.js';

const PASTA_WEB = fileURLToPath(new URL('../dist/web', import.meta.url));

export function criarApp(pool: Pool): express.Express {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.use(express.json({ limit: '32kb' }));

  app.get('/saude', async (_req, res) => {
    const bancoOk = await pool.query('SELECT 1').then(
      () => true,
      () => false,
    );
    res.status(bancoOk ? 200 : 503).json({ banco: bancoOk });
  });
  app.get('/openapi.json', (_req, res) => {
    res.json(documentoOpenApi);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(documentoOpenApi));

  const laboratorio = new LaboratorioService(pool);
  app.use('/api', rotasProdutos(new ProdutosService(pool)), rotasPedidos(new PedidosService(pool)));
  app.post('/api/laboratorio', async (req, res) => {
    res.json(await laboratorio.comparar(disputaSchema.parse(req.body ?? {})));
  });
  if (existsSync(PASTA_WEB)) app.use(express.static(PASTA_WEB));

  app.use((req) => {
    throw new ErroHttp(404, 'rota_inexistente', `Não existe ${req.method} ${req.path}.`);
  });
  app.use(tratarErros);
  return app;
}
