import { describe, expect, it } from 'vitest';
import { ADMIN_UI_HTML } from './admin-ui';

describe('server admin UI', () => {
  it('calls the bootstrap, sign-in and account-management APIs', () => {
    expect(ADMIN_UI_HTML).toContain("'/auth/status'");
    expect(ADMIN_UI_HTML).toContain("'/auth/bootstrap'");
    expect(ADMIN_UI_HTML).toContain("'/auth/login'");
    expect(ADMIN_UI_HTML).toContain("'/admin/accounts'");
  });

  it('is self-contained and serves no remote assets', () => {
    expect(ADMIN_UI_HTML).not.toMatch(/<script[^>]+src=/i);
    expect(ADMIN_UI_HTML).not.toMatch(/https?:\/\//i);
  });
});
