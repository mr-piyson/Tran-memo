import { app } from './app';
import { PORT } from './config';
import { sql } from './db';
import { startHeartbeat } from './ws';

const heartbeat = startHeartbeat();

app.listen({ port: PORT, hostname: '0.0.0.0' }, () => {
  console.log(`tran-memo sync server listening on http://localhost:${PORT}`);
});

async function shutdown(): Promise<void> {
  clearInterval(heartbeat);
  await sql.end();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
