import { criarApp } from './app.js';
import { carregarConfig } from './config.js';
import { criarPool, migrar } from './shared/banco.js';

const config = carregarConfig();
const pool = criarPool(config.DATABASE_URL);
await migrar(pool);

const servidor = criarApp(pool).listen(config.PORT, () => {
  console.log(`Estoque no ar em http://localhost:${config.PORT}`);
});

for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sinal, () => {
    servidor.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
