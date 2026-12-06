import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const server = createApp();
server.listen(port, () => {
  console.log(`order listening on ${port} inventory=${process.env.INVENTORY_URL ?? 'http://inventory:3000'} timeout=${process.env.INVENTORY_TIMEOUT_MS ?? 1000}ms`);
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
