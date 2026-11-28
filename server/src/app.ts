import { Elysia } from 'elysia';
import { authRoutes } from './auth';
import { syncRoutes } from './sync';
import { wsRoutes } from './ws-route';

export function createApp() {
  return new Elysia()
    .get('/health', () => ({ ok: true }))
    .use(authRoutes)
    .use(syncRoutes)
    .use(wsRoutes);
}

export const app = createApp();
