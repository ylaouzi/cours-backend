import { AuthCodeStore } from './auth-code.store';

describe('AuthCodeStore', () => {
  let store: AuthCodeStore;

  beforeEach(() => {
    store = new AuthCodeStore();
  });

  it('redeems a fresh code once', () => {
    const code = store.issue('user-1');
    expect(store.redeem(code)).toBe('user-1');
  });

  it('burns the code — a replay gets nothing', () => {
    const code = store.issue('user-1');
    store.redeem(code);

    // The whole reason a code rides in the URL instead of the JWT: even if the
    // URL leaks through history or logs, the second use is worthless.
    expect(store.redeem(code)).toBeNull();
  });

  it('rejects an unknown code', () => {
    expect(store.redeem('never-issued')).toBeNull();
  });

  it('rejects a code past its TTL', () => {
    jest.useFakeTimers();
    try {
      const code = store.issue('user-1');
      jest.advanceTimersByTime(61_000);
      expect(store.redeem(code)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('issues unpredictable, distinct codes', () => {
    const codes = new Set(
      Array.from({ length: 500 }, () => store.issue('user-1')),
    );
    expect(codes.size).toBe(500);
    // 32 bytes base64url — long enough not to be guessable in the 60s window.
    expect([...codes][0].length).toBeGreaterThanOrEqual(43);
  });

  it('does not leak abandoned codes forever', () => {
    jest.useFakeTimers();
    try {
      Array.from({ length: 10 }, () => store.issue('user-1'));
      jest.advanceTimersByTime(61_000);
      // Issuing sweeps: the 10 expired entries go, leaving only the new one.
      const fresh = store.issue('user-2');
      expect(store['codes'].size).toBe(1);
      expect(store.redeem(fresh)).toBe('user-2');
    } finally {
      jest.useRealTimers();
    }
  });
});
