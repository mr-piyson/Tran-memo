import { describe, expect, it } from 'vitest';
import {
  API_VERSION,
  checkSyncHeaders,
  CLIENT_SCHEMA_VERSION,
  HEADER_API_VERSION,
  HEADER_CLIENT_SCHEMA_VERSION,
  HEADER_PROTOCOL,
  PROTOCOL,
  syncVersionResponse,
} from './protocol';

const validHeaders: Record<string, string> = {
  [HEADER_PROTOCOL]: PROTOCOL,
  [HEADER_API_VERSION]: String(API_VERSION),
  [HEADER_CLIENT_SCHEMA_VERSION]: String(CLIENT_SCHEMA_VERSION),
};

describe('sync version headers', () => {
  it('accepts matching headers', () => {
    expect(checkSyncHeaders(validHeaders)).toEqual({ ok: true });
  });

  it('returns 426 when the protocol differs', () => {
    expect(checkSyncHeaders({ ...validHeaders, [HEADER_PROTOCOL]: 'other-protocol' })).toEqual({
      ok: false,
      status: 426,
      body: {
        code: 'API_VERSION_MISMATCH',
        expected: PROTOCOL,
        received: 'other-protocol',
      },
    });
  });

  it('returns 426 unless the API version matches exactly', () => {
    expect(checkSyncHeaders({ ...validHeaders, [HEADER_API_VERSION]: '2' })).toEqual({
      ok: false,
      status: 426,
      body: {
        code: 'API_VERSION_MISMATCH',
        expected: API_VERSION,
        received: '2',
      },
    });
    expect(checkSyncHeaders({ ...validHeaders, [HEADER_API_VERSION]: '1.0' })).toEqual({
      ok: false,
      status: 426,
      body: {
        code: 'API_VERSION_MISMATCH',
        expected: API_VERSION,
        received: '1.0',
      },
    });
  });

  it('reports a missing required header as 400', () => {
    const headers = { ...validHeaders };
    delete headers[HEADER_CLIENT_SCHEMA_VERSION];
    expect(checkSyncHeaders(headers)).toEqual({
      ok: false,
      status: 400,
      body: { code: 'MISSING_SYNC_HEADER', header: HEADER_CLIENT_SCHEMA_VERSION },
    });
  });

  it('advertises the public version payload', () => {
    expect(syncVersionResponse()).toEqual({
      protocol: PROTOCOL,
      apiVersion: 1,
      minApiVersion: 1,
      maxApiVersion: 1,
      serverSchemaVersion: 8,
    });
  });
});
