import type { DocDefinition, Fetcher, Logger } from '../domain/contracts.js';

/**
 * @description 更新检查结果状态。
 */
export type UpdateStatus =
  | 'Up-to-date'
  | 'Outdated major version'
  | 'Outdated minor version'
  | 'Outdated'
  | 'Untracked'
  | 'Error';

/**
 * @description 单个文档的更新检查结果。
 */
export interface UpdateCheckResult {
  docId: string;
  name: string;
  currentVersion?: string;
  latestVersion?: string;
  status: UpdateStatus;
  reason?: string;
}

/**
 * @description 批量更新检查报告。
 */
export interface UpdateCheckReport {
  startedAt: string;
  finishedAt: string;
  results: UpdateCheckResult[];
}

/**
 * @description 判断两个版本字符串是否更像日期/时间戳。
 * @param version 版本字符串。
 * @returns 是否为日期型版本。
 */
function parseDateVersion(version: string): number | null {
  if (/^\d+$/.test(version) && Number(version) >= 1e9) {
    return Number(version) * 1000;
  }

  if (!/^\d{4}-\d{2}-\d{2}/.test(version)) {
    return null;
  }

  const timestamp = Date.parse(version);
  return Number.isNaN(timestamp) ? null : timestamp;
}

/**
 * @description 按原版 DevDocs 思路比较 semver 风格版本。
 * @param currentVersion 当前版本。
 * @param latestVersion 最新版本。
 * @returns 更新状态。
 */
export function compareVersions(
  currentVersion: string,
  latestVersion: string
): UpdateStatus {
  const currentDate = parseDateVersion(currentVersion);
  const latestDate = parseDateVersion(latestVersion);

  if (currentDate !== null && latestDate !== null) {
    return latestDate > currentDate ? 'Outdated' : 'Up-to-date';
  }

  const currentParts = currentVersion.split(/[-.]/).map((part) => Number(part) || 0);
  const latestParts = latestVersion.split(/[-.]/).map((part) => Number(part) || 0);

  for (const index of [0, 1]) {
    if (index >= currentParts.length || index >= latestParts.length) {
      break;
    }

    if (index === 0 && latestParts[index] > currentParts[index]) {
      return 'Outdated major version';
    }

    if (
      index === 1 &&
      latestParts[index] > currentParts[index] &&
      latestParts[0] === 0 &&
      currentParts[0] === 0
    ) {
      return 'Outdated major version';
    }

    if (
      index === 1 &&
      latestParts[index] > currentParts[index] &&
      latestParts[0] === 1 &&
      currentParts[0] === 1
    ) {
      return 'Outdated major version';
    }

    if (index === 1 && latestParts[index] > currentParts[index]) {
      return 'Outdated minor version';
    }

    if (latestParts[index] < currentParts[index]) {
      return 'Up-to-date';
    }
  }

  return 'Up-to-date';
}

/**
 * @description 执行单个文档的更新检查。
 * @param doc 文档定义。
 * @param fetcher 抓取器。
 * @param logger 日志器。
 * @returns 更新检查结果。
 */
async function checkDocUpdate(
  doc: DocDefinition,
  fetcher: Fetcher,
  logger?: Logger
): Promise<UpdateCheckResult> {
  if (!doc.currentVersion) {
    return {
      docId: doc.id,
      name: doc.name,
      status: 'Untracked',
      reason: 'currentVersion not configured'
    };
  }

  const resolveLatest = doc.resolveLatestVersion ?? doc.resolveVersion;
  if (!resolveLatest) {
    return {
      docId: doc.id,
      name: doc.name,
      currentVersion: doc.currentVersion,
      status: 'Untracked',
      reason: 'latest version resolver not implemented'
    };
  }

  try {
    logger?.info('Checking updates', { docId: doc.id });
    const latestVersion = await resolveLatest.call(doc, fetcher);

    if (!latestVersion) {
      return {
        docId: doc.id,
        name: doc.name,
        currentVersion: doc.currentVersion,
        status: 'Error',
        reason: 'latest version is empty'
      };
    }

    return {
      docId: doc.id,
      name: doc.name,
      currentVersion: doc.currentVersion,
      latestVersion,
      status: compareVersions(doc.currentVersion, latestVersion)
    };
  } catch (error) {
    return {
      docId: doc.id,
      name: doc.name,
      currentVersion: doc.currentVersion,
      status: 'Error',
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}

/**
 * @description 批量检查文档更新状态。
 * @param docs 文档定义列表。
 * @param fetcher 抓取器。
 * @param logger 日志器。
 * @returns 聚合更新检查报告。
 */
export async function checkUpdates(
  docs: DocDefinition[],
  fetcher: Fetcher,
  logger?: Logger
): Promise<UpdateCheckReport> {
  const startedAt = new Date().toISOString();
  const results: UpdateCheckResult[] = [];

  for (const doc of docs) {
    results.push(await checkDocUpdate(doc, fetcher, logger));
  }

  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    results
  };
}
