const { createHash } = require('node:crypto');
const { existsSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const releaseDir = join(root, 'release');
const { version } = require(join(root, 'package.json'));
const artifacts = [
  `Budżet Domowy-Setup-${version}.exe`,
  `Budżet Domowy-Portable-${version}.exe`
];

for (const name of artifacts) {
  if (!existsSync(join(releaseDir, name))) throw new Error(`Brak artefaktu wydania: ${name}`);
}

const checksums = artifacts.map((name) => {
  const digest = createHash('sha256').update(readFileSync(join(releaseDir, name))).digest('hex').toUpperCase();
  return `${digest} *${name}`;
});

writeFileSync(join(releaseDir, 'SHA256SUMS.txt'), `${checksums.join('\r\n')}\r\n`, 'utf8');
writeFileSync(join(releaseDir, 'INFORMACJE_O_WYDANIU.txt'), [
  `Budżet Domowy ${version}`,
  '',
  `${artifacts[0]}`,
  '  Instalator dla Windows 64-bit z możliwością wyboru folderu instalacji.',
  '',
  `${artifacts[1]}`,
  '  Wersja portable dla Windows 64-bit. Nie wymaga instalacji.',
  '',
  'Pliki nie są podpisane certyfikatem wydawcy. Windows może wyświetlić ostrzeżenie SmartScreen.',
  'Sumy kontrolne SHA-256 znajdują się w pliku SHA256SUMS.txt.'
].join('\r\n') + '\r\n', 'utf8');

for (const generatedName of ['builder-debug.yml', `Budżet Domowy-Setup-${version}.exe.blockmap`]) {
  const generatedPath = join(releaseDir, generatedName);
  if (existsSync(generatedPath)) rmSync(generatedPath, { force: true });
}
