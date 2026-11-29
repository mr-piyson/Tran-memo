import { Elysia } from 'elysia';
import { adminRoutes } from './admin';
import { adminUiRoutes } from './admin-ui';
import { authRoutes } from './auth';
import { syncRoutes } from './sync';
import { wsRoutes } from './ws-route';

// The Tauri WebView (tauri://localhost) and the browser admin console are
// different origins from the API, so every response needs CORS headers.
const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'access-control-allow-headers':
    'content-type, authorization, x-sync-protocol, x-sync-api-version, x-client-schema-version',
  'access-control-max-age': '86400',
};

export function createApp() {
  return new Elysia()
    .onRequest(({ request, set }) => {
      Object.assign(set.headers, CORS_HEADERS);
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
    })
    .get('/health', () => ({ ok: true }))
    .use(authRoutes)
    .use(adminRoutes)
    .use(adminUiRoutes)
    .use(syncRoutes)
    .use(wsRoutes);
}

export const app = createApp();
