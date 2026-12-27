const { execFileSync } = require('node:child_process');
const path = require('node:path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const productFilename = context.packager.appInfo.productFilename;
  const executable = path.join(context.appOutDir, `${productFilename}.exe`);
  const tool = path.join(context.packager.projectDir, 'resources', 'rcedit-x64.exe');
  const icon = path.join(context.packager.projectDir, 'resources', 'icon.ico');
  const version = context.packager.appInfo.version;

  execFileSync(tool, [
    executable,
    '--set-icon', icon,
    '--set-file-version', version,
    '--set-product-version', version,
    '--set-version-string', 'ProductName', 'Budżet Domowy',
    '--set-version-string', 'FileDescription', 'Budżet Domowy',
    '--set-version-string', 'CompanyName', 'Budżet Domowy',
    '--set-version-string', 'InternalName', 'Budżet Domowy',
    '--set-version-string', 'OriginalFilename', 'Budzet Domowy.exe'
  ], { stdio: 'inherit' });
};
