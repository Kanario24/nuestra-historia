import { config } from './config';
import { createApp } from './app';
import { prisma } from './db';
import { recoverOrphanRuns, startScheduler, stopAllSessions } from './modules/sessions/runner';

async function main() {
  await prisma.$connect();
  await recoverOrphanRuns();
  startScheduler();
  const server = createApp().listen(config.port, () => {
    console.log(`FC27 Trading Pro API escuchando en http://localhost:${config.port}`);
  });
  const shutdown = async () => {
    await stopAllSessions('Servidor detenido');
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
