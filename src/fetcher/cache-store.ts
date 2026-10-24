import { createHash } from 'node:crypto';
import { hasFileErrorCode, readContainedText, writeContainedText } from '../storage/safe-path.js';

/**
 * @description 单条缓存记录。
 */
export interface CacheEntry {
  body: string;
  createdAt: number;
}

/**
 * @description 抓取缓存存储接口。
 */
export interface CacheStore {
  get(key: string): Promise<CacheEntry | null>;
  set(key: string, entry: CacheEntry): Promise<void>;
}

/**
 * @description 内存缓存实现，适合测试或短生命周期运行。
 */
export class MemoryCacheStore implements CacheStore {
  private readonly store = new Map<string, CacheEntry>();

  /**
   * @description 读取缓存。
   * @param key 缓存键。
   * @returns 命中的缓存记录。
   */
  async get(key: string): Promise<CacheEntry | null> {
    return this.store.get(key) ?? null;
  }

  /**
   * @description 写入缓存。
   * @param key 缓存键。
   * @param entry 缓存记录。
   */
  async set(key: string, entry: CacheEntry): Promise<void> {
    this.store.set(key, entry);
  }
}

/**
 * @description 基于文件系统的缓存实现。
 */
export class FileSystemCacheStore implements CacheStore {
  private readonly rootDir: string;

  /**
   * @description 创建文件缓存。
   * @param rootDir 缓存目录。
   */
  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  /**
   * @description 计算缓存文件路径。
   * @param key 缓存键。
   * @returns 缓存文件路径。
   */
  private getCachePath(key: string): string {
    const hashedKey = createHash('sha1').update(key).digest('hex');
    return `${hashedKey}.json`;
  }

  /**
   * @description 读取缓存记录。
   * @param key 缓存键。
   * @returns 命中的缓存记录。
   */
  async get(key: string): Promise<CacheEntry | null> {
    try {
      const content = await readContainedText(this.rootDir, this.getCachePath(key));
      return JSON.parse(content) as CacheEntry;
    } catch (error) {
      if (hasFileErrorCode(error, 'ENOENT') || error instanceof SyntaxError) return null;
      throw error;
    }
  }

  /**
   * @description 写入缓存记录。
   * @param key 缓存键。
   * @param entry 缓存值。
   */
  async set(key: string, entry: CacheEntry): Promise<void> {
    await writeContainedText(this.rootDir, this.getCachePath(key), JSON.stringify(entry));
  }
}
