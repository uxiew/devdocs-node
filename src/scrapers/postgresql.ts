import type { DocDefinition } from '../domain/contracts.js';
import { cleanPostgresContainer, resolvePostgresTitle } from './postgresql/clean-html.js';
import {
  POSTGRES_ATTRIBUTION,
  POSTGRES_BASE_URL,
  POSTGRES_RELEASE,
  POSTGRES_START_PATHS
} from './postgresql/constants.js';
import { collectPostgresEntries } from './postgresql/entries.js';
import { resolvePostgresRootEntry, resolvePostgresType } from './postgresql/metadata.js';
import {
  canonicalizePostgresUrl,
  discoverPostgresLinks,
  getPostgresPagePath,
  shouldVisitPostgresUrl
} from './postgresql/urls.js';
import { resolvePostgresVersion } from './postgresql/version.js';
import { createRuleBasedDocDefinition } from './rule-based-doc.js';

/**
 * @description PostgreSQL 文档定义，迁移原版 `postgresql.rb`。
 */
export const postgresqlDefinition: DocDefinition = createRuleBasedDocDefinition({
  id: 'postgresql',
  name: 'PostgreSQL',
  slug: 'postgresql',
  type: 'postgres',
  baseUrl: POSTGRES_BASE_URL,
  startUrls: POSTGRES_START_PATHS.map((path) => `${POSTGRES_BASE_URL}${path}`),
  currentVersion: POSTGRES_RELEASE,
  release: POSTGRES_RELEASE,
  attribution: POSTGRES_ATTRIBUTION,
  runExpectations: {
    minPageCount: 500,
    minEntryCount: 1000,
    requiredPaths: ['reference', 'sql-select', 'functions-string', 'runtime-config'],
    requiredTypes: ['Commands', 'Functions: String', 'Server Configuration'],
    requiredAttributionIncludes: ['PostgreSQL License']
  },
  links: {
    home: 'https://www.postgresql.org/',
    code: 'https://git.postgresql.org/gitweb/?p=postgresql.git'
  },
  canonicalizeUrl: canonicalizePostgresUrl,
  shouldVisit: shouldVisitPostgresUrl,
  discoverLinks: discoverPostgresLinks,
  resolveVersion: resolvePostgresVersion,
  transform: {
    container: ({ $ }) => $('#docContent').first(),
    pathResolver: (_doc, url) => getPostgresPagePath(url),
    cleanHtml: cleanPostgresContainer,
    titleResolver: resolvePostgresTitle,
    entryType: resolvePostgresType,
    rootEntryResolver: resolvePostgresRootEntry,
    collectEntries: collectPostgresEntries
  }
});
