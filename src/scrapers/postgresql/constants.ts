/**
 * @description PostgreSQL major version currently migrated from upstream docs.
 */
export const POSTGRES_VERSION = '18';

/**
 * @description PostgreSQL release pinned for generated metadata.
 */
export const POSTGRES_RELEASE = '18.3';

/**
 * @description PostgreSQL documentation base URL.
 */
export const POSTGRES_BASE_URL = `https://www.postgresql.org/docs/${POSTGRES_VERSION}/`;

/**
 * @description PostgreSQL documentation attribution text.
 */
export const POSTGRES_ATTRIBUTION = [
  '&copy; 1996&ndash;2026 The PostgreSQL Global Development Group',
  'Licensed under the PostgreSQL License.'
].join('<br>');

/**
 * @description Original DevDocs-style initial pages used as controlled discovery roots.
 */
export const POSTGRES_START_PATHS = [
  'reference.html',
  'sql.html',
  'admin.html',
  'internals.html',
  'appendixes.html',
  'tutorial.html'
];

/**
 * @description Exact PostgreSQL paths that should not be crawled.
 */
export const POSTGRES_SKIP_PATHS = new Set([
  'index.html',
  'ddl-others.html',
  'functions-event-triggers.html',
  'functions-trigger.html',
  'textsearch-migration.html',
  'supported-platforms.html',
  'error-message-reporting.html',
  'error-style-guide.html',
  'plhandler.html',
  'sourcerepo.html',
  'git.html',
  'bug-reporting.html',
  'client-interfaces.html'
]);

/**
 * @description PostgreSQL path prefixes that should not be crawled.
 */
export const POSTGRES_SKIP_PREFIXES = [
  'install',
  'regress',
  'protocol',
  'source',
  'nls',
  'fdw',
  'tablesample',
  'custom-scan',
  'bki',
  'release',
  'contrib-prog',
  'external',
  'docguide',
  'features',
  'unsupported-features'
];

/**
 * @description PostgreSQL root entry names that should be normalized.
 */
export const POSTGRES_REPLACE_NAMES = new Map([
  ['Sorting Rows', 'ORDER BY'],
  ['Select Lists', 'SELECT Lists'],
  ['Comparison Functions and Operators', 'Comparisons'],
  ['Data Type Formatting Functions', 'Formatting Functions'],
  ['Enum Support Functions', 'Enum Functions'],
  ['Row and Array Comparisons', 'Array Comparisons'],
  ['Sequence Manipulation Functions', 'Sequence Functions'],
  ['System Administration Functions', 'Administration Functions'],
  ['System Information Functions', 'Information Functions']
]);

/**
 * @description PostgreSQL types whose root entry should include the type prefix.
 */
export const POSTGRES_PREPEND_TYPES = new Set([
  'Type Conversion',
  'Full Text Search',
  'Performance Tips',
  'Server Configuration',
  'Monitoring'
]);

/**
 * @description PostgreSQL chapter names normalized into shorter entry types.
 */
export const POSTGRES_REPLACE_TYPES = new Map([
  ['Routine Database Maintenance Tasks', 'Maintenance'],
  ['High Availability, Load Balancing, and Replication', 'High Availability'],
  ['Monitoring Database Activity', 'Monitoring'],
  ['Monitoring Disk Usage', 'Monitoring'],
  ['Reliability and the Write-Ahead Log', 'Write-Ahead Log'],
  ['Overview of PostgreSQL Internals', 'Internals'],
  ['System Catalogs', 'Internals: Catalogs'],
  ['How the Planner Uses Statistics', 'Internals'],
  ['Index Access Method Interface Definition', 'Index Access Method'],
  ['Database Physical Storage', 'Physical Storage']
]);

/**
 * @description PostgreSQL chapter names that should be classified as internals.
 */
export const POSTGRES_INTERNAL_TYPES = new Set([
  'Genetic Query Optimizer',
  'Index Access Method',
  'GiST Indexes',
  'SP-GiST Indexes',
  'GIN Indexes',
  'BRIN Indexes',
  'Physical Storage'
]);

/**
 * @description PostgreSQL pages where additional generated entries are too noisy.
 */
export const POSTGRES_SKIP_ENTRY_SLUGS = new Set(['config-setting', 'applevel-consistency']);

/**
 * @description PostgreSQL types where additional generated entries are too noisy.
 */
export const POSTGRES_SKIP_ENTRY_TYPES = new Set([
  'Localization',
  'Type Conversion',
  'Full Text Search',
  'Performance Tips',
  'Client Authentication',
  'Managing Databases',
  'Maintenance',
  'Backup and Restore',
  'High Availability',
  'Monitoring'
]);
