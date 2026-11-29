import { describe, expect, it } from 'vitest';
import {
  canRestrictAccount,
  parseAccountCreate,
  parseAccountUpdate,
  shouldRevokeSessions,
} from './admin';

describe('account input parsing', () => {
  it('creates a normal account with a default role', () => {
    expect(parseAccountCreate({ email: '  User@Example.COM ', password: 'long-enough' })).toEqual({
      email: 'user@example.com',
      password: 'long-enough',
      role: 'user',
    });
  });

  it('accepts an explicit admin role but rejects unknown roles', () => {
    expect(parseAccountCreate({ email: 'a@b.co', password: 'long-enough', role: 'admin' })?.role).toBe(
      'admin',
    );
    expect(parseAccountCreate({ email: 'a@b.co', password: 'long-enough', role: 'root' })).toBeNull();
  });

  it('rejects bad emails and short passwords', () => {
    expect(parseAccountCreate({ email: 'nope', password: 'long-enough' })).toBeNull();
    expect(parseAccountCreate({ email: 'a@b.co', password: 'short' })).toBeNull();
  });

  it('updates only supplied fields and rejects an empty patch', () => {
    expect(parseAccountUpdate({ role: 'admin', active: false })).toEqual({
      role: 'admin',
      active: false,
    });
    expect(parseAccountUpdate({})).toBeNull();
    expect(parseAccountUpdate({ active: 'no' })).toBeNull();
    expect(parseAccountUpdate({ role: 'owner' })).toBeNull();
    expect(parseAccountUpdate({ email: 'bad-email' })).toBeNull();
  });
});

describe('session revocation', () => {
  const existing = { role: 'admin' as const, active: true };

  it('keeps sessions for unchanged fields', () => {
    expect(shouldRevokeSessions({ email: 'new@example.com' }, existing)).toBe(false);
    expect(shouldRevokeSessions({ role: 'admin', active: true }, existing)).toBe(false);
  });

  it('revokes sessions on a real credential or access change', () => {
    expect(shouldRevokeSessions({ password: 'long-enough' }, existing)).toBe(true);
    expect(shouldRevokeSessions({ role: 'user' }, existing)).toBe(true);
    expect(shouldRevokeSessions({ active: false }, existing)).toBe(true);
  });
});

describe('account restriction guard', () => {
  it('never lets an actor restrict themselves', () => {
    expect(canRestrictAccount({ id: 'a', role: 'admin' }, 'a', 3)).toBe(false);
    expect(canRestrictAccount({ id: 'a', role: 'user' }, 'a', 3)).toBe(false);
  });

  it('protects the last active admin', () => {
    expect(canRestrictAccount({ id: 'b', role: 'admin' }, 'a', 1)).toBe(false);
    expect(canRestrictAccount({ id: 'b', role: 'admin' }, 'a', 2)).toBe(true);
  });

  it('allows restricting ordinary users', () => {
    expect(canRestrictAccount({ id: 'b', role: 'user' }, 'a', 1)).toBe(true);
  });
});
