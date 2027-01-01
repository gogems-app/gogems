/**
 * FR-05 预期事件指纹防回声器（M0 四端 300 次写入实测 0 泄漏）：
 * 写入浏览器 API 之前先登记指纹（有效期 5 秒）；
 * 收到本地事件时如匹配则消费掉指纹并不再上报，避免 Chrome onCreated 早于 create() 回调导致的漏判。
 */

export interface EchoFingerprint {
  event: 'create' | 'update' | 'move' | 'remove';
  nativeId?: string;
  parentId?: string;
  title?: string;
  url?: string;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 5000;

export function normalizeEchoUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).href;
  } catch {
    return trimmed;
  }
}

export class EchoGuard {
  private entries: EchoFingerprint[] = [];

  register(fp: Omit<EchoFingerprint, 'expiresAt'>, ttlMs = DEFAULT_TTL_MS): () => void {
    this.prune();
    const entry = {
      ...fp,
      url: normalizeEchoUrl(fp.url),
      expiresAt: Date.now() + ttlMs,
    };
    this.entries.push(entry);
    // An API rejection must only cancel the fingerprint of this particular write.
    return () => {
      const index = this.entries.indexOf(entry);
      if (index >= 0) this.entries.splice(index, 1);
    };
  }

  consume(event: EchoFingerprint['event'], candidate: {
    nativeId?: string;
    parentId?: string;
    title?: string;
    url?: string;
  }): boolean {
    const now = Date.now();
    this.prune(now);
    const normalizedCandidateUrl = normalizeEchoUrl(candidate.url);

    const idx = this.entries.findIndex((e) => {
      if (e.event !== event) return false;
      if (event === 'create' && Boolean(e.url) !== Boolean(normalizedCandidateUrl)) return false;
      if (e.nativeId !== undefined && candidate.nativeId !== undefined && e.nativeId !== candidate.nativeId) {
        return false;
      }
      if (e.parentId !== undefined && candidate.parentId !== undefined && e.parentId !== candidate.parentId) {
        return false;
      }
      if (e.title !== undefined && candidate.title !== undefined && e.title !== candidate.title) {
        return false;
      }
      if (e.url !== undefined && normalizedCandidateUrl !== undefined && e.url !== normalizedCandidateUrl) {
        return false;
      }
      return true;
    });

    if (idx >= 0) {
      this.entries.splice(idx, 1);
      return true;
    }
    return false;
  }

  private prune(now = Date.now()): void {
    this.entries = this.entries.filter((e) => e.expiresAt > now);
  }
}
