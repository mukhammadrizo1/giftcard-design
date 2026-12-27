import type { StorageAdapter } from 'grammy';

const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

/**
 * Lightweight Cloudflare KV storage adapter for grammY sessions.
 * Uses expirationTtl so stale wizard states clean themselves up automatically.
 */
export class CloudflareKvSessionStorage<T> implements StorageAdapter<T> {
  constructor(private readonly kv: KVNamespace) {}

  private keyFor(key: string): string {
    return `tg:session:${key}`;
  }

  async read(key: string): Promise<T | undefined> {
    const raw = await this.kv.get(this.keyFor(key), 'text');
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  async write(key: string, value: T): Promise<void> {
    await this.kv.put(this.keyFor(key), JSON.stringify(value), {
      expirationTtl: SESSION_TTL_SECONDS
    });
  }

  async delete(key: string): Promise<void> {
    await this.kv.delete(this.keyFor(key));
  }
}
