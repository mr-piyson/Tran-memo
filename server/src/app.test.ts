import { describe, expect, it } from 'vitest';
import { createApp } from './app';

describe('CORS', () => {
  const app = createApp();

  it('answers preflight requests from the Tauri WebView origin', async () => {
    const response = await app.handle(
      new Request('http://localhost/auth/status', {
        method: 'OPTIONS',
        headers: {
          origin: 'tauri://localhost',
          'access-control-request-method': 'POST',
        },
      }),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('adds allow-origin to normal responses', async () => {
    const response = await app.handle(
      new Request('http://localhost/health', { headers: { origin: 'http://tauri.localhost' } }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });
});
