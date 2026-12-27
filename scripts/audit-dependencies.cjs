// Read-only dependency audit. Writes reports only to the explicitly selected output directory.
const { spawnSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { resolve, join } = require('node:path');
const root = resolve(__dirname, '..');
const output = resolve(process.argv[2] || join(root, 'audit-reports'));
mkdirSync(output, { recursive: true });
for (const [name, command] of [['all', 'npm audit --json'], ['production', 'npm audit --omit=dev --json']]) {
  const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command], { cwd:root, encoding:'utf8', windowsHide:true, maxBuffer:8*1024*1024 });
  if (result.error) throw result.error;
  if (result.status !== 0 && result.status !== 1) throw new Error(result.stderr || 'Nie udało się odczytać audytu.');
  const report = JSON.parse(result.stdout);
  if (report.error) throw new Error(JSON.stringify(report.error));
  writeFileSync(join(output, `dependencies-${name}.json`), JSON.stringify(report,null,2));
  console.log(name, JSON.stringify(report.metadata.vulnerabilities));
}
console.log('Raporty:', output);
