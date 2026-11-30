import { beforeEach, describe, expect, it } from "vitest";

import {
  clearSessionExpired,
  consumeVoluntarySignOut,
  markSessionExpired,
  markVoluntarySignOut,
  readSessionExpired,
  SESSION_EXPIRED_MAX_AGE_MS,
} from "../../src/features/auth/session-expiry";

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

beforeEach(() => {
  (globalThis as unknown as { sessionStorage: Storage }).sessionStorage =
    new MemoryStorage() as unknown as Storage;
  clearSessionExpired();
  consumeVoluntarySignOut();
});

describe("session expiry notice", () => {
  it("records and reads back the address that was signed out", () => {
    markSessionExpired("ryan@example.com", 1_000);
    expect(readSessionExpired(1_000)).toEqual({ email: "ryan@example.com", at: 1_000 });
  });

  it("keeps the notice for a short while and then forgets it", () => {
    markSessionExpired(null, 1_000);
    expect(readSessionExpired(1_000 + SESSION_EXPIRED_MAX_AGE_MS - 1)).not.toBeNull();
    expect(readSessionExpired(1_000 + SESSION_EXPIRED_MAX_AGE_MS + 1)).toBeNull();
    // ...and drops it from storage when it is stale.
    markSessionExpired(null, 1_000);
    readSessionExpired(2_000_000);
    expect(readSessionExpired(2_000_000)).toBeNull();
  });

  it("survives junk in storage without throwing", () => {
    (globalThis as unknown as { sessionStorage: Storage }).sessionStorage.setItem(
      "mm.session-expired",
      "not json",
    );
    expect(readSessionExpired()).toBeNull();
  });

  it("no-ops when storage is unavailable", () => {
    delete (globalThis as unknown as { sessionStorage?: Storage }).sessionStorage;
    expect(() => markSessionExpired("x@y.z")).not.toThrow();
    expect(readSessionExpired()).toBeNull();
    expect(() => clearSessionExpired()).not.toThrow();
  });

  it("reports a voluntary sign-out exactly once", () => {
    expect(consumeVoluntarySignOut()).toBe(false);
    markVoluntarySignOut();
    expect(consumeVoluntarySignOut()).toBe(true);
    expect(consumeVoluntarySignOut()).toBe(false);
  });
});
