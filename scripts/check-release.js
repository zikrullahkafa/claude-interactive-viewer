'use strict';
// Controleert of een release compleet is, vlak voordat de workflow Release hem openbaar maakt:
// staat alles erin wat de geïnstalleerde apps nodig hebben om zichzelf bij te werken, en kloppen de
// controlesommen? Een app die een halve release vindt, kan niet bijwerken.
//
// Gebruik: node scripts/check-release.js <map met de gedownloade bestanden> <versie>

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { parseLatestYml } = require('../lib/macupdate');
const { build } = require('../package.json');

const fileName = (template, version, ext) => template.replace('${version}', version).replace('${ext}', ext);

// Wat er per systeem in de release moet staan (namen uit package.json, "build").
const expectedFiles = (version) => [
  { name: 'Windows', yml: 'latest.yml', installer: fileName(build.win.artifactName, version, 'exe') },
  { name: 'Mac', yml: 'latest-mac.yml', installer: fileName(build.dmg.artifactName, version, 'dmg') },
];

async function sha512(file) {
  const hash = crypto.createHash('sha512');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('base64');
}

// Geeft een lijst met problemen; leeg = compleet.
async function checkRelease(dir, version) {
  const problems = [];
  const has = (name) => {
    const ok = fs.existsSync(path.join(dir, name));
    if (!ok) problems.push(`${name} ontbreekt`);
    return ok;
  };
  for (const { name, yml, installer } of expectedFiles(version)) {
    const present = has(installer);
    has(`${installer}.blockmap`);
    if (!has(yml)) continue;
    const info = parseLatestYml(fs.readFileSync(path.join(dir, yml), 'utf8'));
    if (info.version !== version) problems.push(`${yml}: versie ${info.version} in plaats van ${version}`);
    if (info.path !== installer) problems.push(`${yml}: verwijst naar ${info.path} in plaats van ${installer}`);
    if (present && (await sha512(path.join(dir, installer))) !== info.sha512) {
      problems.push(`${name}: de controlesom van ${installer} klopt niet met ${yml}`);
    }
  }
  return problems;
}

module.exports = { checkRelease, expectedFiles };

if (require.main === module) {
  const [dir, version] = process.argv.slice(2);
  if (!dir || !version) {
    console.error('Gebruik: node scripts/check-release.js <map> <versie>');
    process.exit(2);
  }
  checkRelease(dir, version).then((problems) => {
    for (const p of problems) console.error(`::error::${p}`);
    if (!problems.length) console.log(`Release ${version} is compleet: Windows en Mac, controlesommen kloppen.`);
    process.exitCode = problems.length ? 1 : 0;
  });
}
