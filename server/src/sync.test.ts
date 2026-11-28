import { describe, expect, it } from 'vitest';
import { parsePushBody } from './sync';

const mutationId = '11111111-1111-4111-8111-111111111111';
const recordPublicId = '22222222-2222-4222-8222-222222222222';
const deviceId = '33333333-3333-4333-8333-333333333333';

function body(overrides: Record<string, unknown> = {}) {
  return {
    mutations: [
      {
        id: mutationId,
        entityType: 'entities',
        recordPublicId,
        operation: 'upsert',
        payload: { name: 'Test' },
        hlc: '2026-01-01T00:00:00.000Z-0001',
        deviceId,
        ...overrides,
      },
    ],
  };
}

describe('push body validation', () => {
  it('accepts a well-formed mutation', () => {
    expect(parsePushBody(body())).toHaveLength(1);
  });

  it('rejects entity types outside the whitelist', () => {
    expect(parsePushBody(body({ entityType: 'users' }))).toBeNull();
  });

  it('rejects unknown operations and malformed identifiers', () => {
    expect(parsePushBody(body({ operation: 'create' }))).toBeNull();
    expect(parsePushBody(body({ deviceId: 'not-a-uuid' }))).toBeNull();
  });

  it('rejects a non-object payload', () => {
    expect(parsePushBody(body({ payload: [] }))).toBeNull();
  });
});
