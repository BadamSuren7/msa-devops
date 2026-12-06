import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const server = createApp();
server.listen(port, () => {
  console.log(`inventory version=${process.env.APP_VERSION ?? 'v1'} build=${process.env.GIT_SHA ?? 'dev'} listening on ${port} delay=${process.env.ARTIFICIAL_DELAY_MS ?? 0}`);
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
