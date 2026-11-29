import { Elysia } from 'elysia';
import { adminRoutes } from './admin';
import { adminUiRoutes } from './admin-ui';
import { authRoutes } from './auth';
import { syncRoutes } from './sync';
import { wsRoutes } from './ws-route';

export function createApp() {
  return new Elysia()
    .get('/health', () => ({ ok: true }))
    .use(authRoutes)
    .use(adminRoutes)
    .use(adminUiRoutes)
    .use(syncRoutes)
    .use(wsRoutes);
}

export const app = createApp();
