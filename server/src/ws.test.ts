import { describe, expect, it } from 'vitest';
import {
  parseBearerToken,
  parseWsCredentials,
  selectBearerSubprotocol,
  SERVER_EVENTS,
} from './ws';

describe('WebSocket auth parsing', () => {
  it('reads an opaque token from the bearer subprotocol', () => {
    expect(parseWsCredentials('bearer.raw-token')).toBe('raw-token');
    expect(selectBearerSubprotocol('other, bearer.raw-token')).toBe('bearer.raw-token');
  });

  it('falls back to an Authorization header', () => {
    expect(parseWsCredentials(undefined, 'Bearer header-token')).toBe('header-token');
    expect(parseWsCredentials('not-a-bearer-protocol', 'Bearer header-token')).toBe(
      'header-token',
    );
  });

  it('prefers the subprotocol when both credentials are present', () => {
    expect(parseWsCredentials('bearer.protocol-token', 'Bearer header-token')).toBe(
      'protocol-token',
    );
  });

  it('handles arrays, case, and empty tokens', () => {
    expect(parseWsCredentials(['other', 'BEARER.array-token'])).toBe('array-token');
    expect(parseBearerToken('Bearer lower-case')).toBe('lower-case');
    expect(parseWsCredentials('bearer.')).toBeNull();
    expect(parseWsCredentials(undefined)).toBeNull();
  });

  it('reserves sync:changed without emitting it', () => {
    expect(SERVER_EVENTS.SYNC_CHANGED).toBe('sync:changed');
  });
});
