// Runs native encrypted-SQLite regression tests using Electron's ABI, never userData.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const temp = process.env.TEMP || process.env.TMP;
if (!temp) throw Error('Ustaw TEMP na katalog testowy z wystarczającą ilością miejsca.');
fs.mkdirSync(temp, { recursive: true });
const scratch = fs.mkdtempSync(path.join(temp, 'release-safety-'));
const bundle = path.join(scratch, 'services.cjs');
require('esbuild').buildSync({
  stdin: { contents: [
    "export { FinanceService } from './src/main/application/finance/FinanceService';",
    "export { TaxFundingService } from './src/main/application/taxFunding/TaxFundingService';",
    "export { annualDefaults } from './src/shared/taxPlanning';",
    "export { defaultAccountEvidence } from './src/shared/taxAdvanced';",
    "export { taxFundingRouter } from './src/main/ipc/routers/taxFunding.router';",
    "export { BackupService } from './src/main/infrastructure/backup/BackupService';",
    "export { KeyManager } from './src/main/infrastructure/security/KeyManager';",
    "export { ProfileManager } from './src/main/infrastructure/profiles/ProfileManager';",
    "export { MigrationRunner } from './src/main/infrastructure/persistence/MigrationRunner';",
    "export { openDatabase } from './src/main/infrastructure/persistence/db';",
    "export { financeRouter } from './src/main/ipc/routers/finance.router';",
    "export { rekeyDatabase, snapshotDatabase } from './src/main/infrastructure/persistence/databaseSnapshot';",
    "export { PrismaTransactionRepository } from './src/main/infrastructure/persistence/repositories/PrismaTransactionRepository';",
    "export { PrismaGenericBetterSQLite3 } from './node_modules/prisma-generic-better-sqlite3/src/index';"
  ].join('\n'), resolveDir: root, loader: 'ts' },
  outfile: bundle, bundle: true, platform: 'node', format: 'cjs', target: 'node22',
  define: { 'import.meta.url': JSON.stringify(require('node:url').pathToFileURL(path.join(root, 'src/main/infrastructure/persistence/db.ts')).href) },
  alias: { '@main': path.join(root, 'src/main'), '@shared': path.join(root, 'src/shared'), '@domowy-portfel/core': path.resolve(root, 'packages/core') },
  external: ['electron', 'argon2', 'xlsx', 'better-sqlite3', 'better-sqlite3-multiple-ciphers']
});
const env = { ...process.env, RELEASE_SAFETY_ROOT: root, RELEASE_SAFETY_DIR: scratch, RELEASE_SAFETY_BUNDLE: bundle, NODE_PATH: path.join(root, 'node_modules') };
delete env.ELECTRON_RUN_AS_NODE;
const uiScript = process.argv.includes('--tour-ui') ? 'tour-ui.native.cjs' : process.argv.includes('--damaged-start') ? 'damaged-start.native.cjs' : process.argv.includes('--first-run-ui') ? 'first-run-ui.native.cjs' : process.argv.includes('--broker-ui') ? 'broker-import-ui.native.cjs' : process.argv.includes('--shell-ui') ? 'shell-ui.native.cjs' : process.argv.includes('--tax-setup-ui') ? 'tax-setup-ui.native.cjs' : process.argv.includes('--tax-ui') ? 'tax-funding-ui.native.cjs' : 'release-safety.native.cjs';
const result = spawnSync(require('electron'), [path.join(__dirname, uiScript)], { env, windowsHide: true, timeout: process.argv.includes('--tax-ui') ? 920000 : process.argv.includes('--shell-ui') ? 440000 : process.argv.includes('--tax-setup-ui') ? 920000 : 260000, encoding: 'utf8' });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
const report = path.join(scratch, 'result.json');
if (fs.existsSync(report)) {
  const data = JSON.parse(fs.readFileSync(report, 'utf8'));
  process.stdout.write(JSON.stringify({ passed: data.passed, states: data.states?.length, checks: data.checks, overflows: data.overflows, errors: data.errors, error: data.error }, null, 2) + '\n');
}
console.log('Raport testów:', report);
if (result.error) console.error(result.error.message);
process.exit(result.status === 0 && fs.existsSync(report) ? 0 : 1);
