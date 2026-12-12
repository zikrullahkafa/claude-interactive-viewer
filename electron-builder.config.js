'use strict';
// Bouwinstellingen voor electron-builder. De basis staat in package.json ("build"); dit bestand
// past alleen de Mac-ondertekening aan, afhankelijk van wat er in de omgeving staat:
//
// - Geen certificaat (CSC_LINK leeg): ad-hoc ondertekend, zoals altijd. macOS vraagt dan bij de
//   eerste start om "Open toch".
// - Developer ID-certificaat (CSC_LINK + CSC_KEY_PASSWORD) én App Store Connect API-sleutel
//   (APPLE_API_KEY = pad naar het .p8-bestand, APPLE_API_KEY_ID, APPLE_API_ISSUER): echt
//   ondertekend met hardened runtime en genotariseerd door Apple. Dan opent de app zonder
//   waarschuwing.
//
// Een certificaat zonder volledige API-sleutel geeft een fout: een ondertekende maar niet
// genotariseerde app wordt door macOS nog steeds tegengehouden, dus liever niet stil uitbrengen.
//
// Gebruik: electron-builder --config electron-builder.config.js (zie package.json en de workflow
// Release). Zonder --config leest electron-builder alleen package.json (ad-hoc).

const pkg = require('./package.json');

const NOTARY_VARS = ['APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER'];

function buildConfig(env = process.env) {
  const base = pkg.build;
  if (!env.CSC_LINK) return base;

  const missing = NOTARY_VARS.filter((k) => !env[k]);
  if (missing.length) {
    throw new Error(
      `Mac-certificaat gevonden, maar notariseren kan niet: ${missing.join(', ')} ontbreekt. ` +
        'Zet de API-sleutel van App Store Connect ook in de GitHub-geheimen (zie README, Apple-ondertekening).'
    );
  }
  if (!env.CSC_KEY_PASSWORD) {
    throw new Error('Mac-certificaat gevonden, maar CSC_KEY_PASSWORD (het wachtwoord van het .p12-bestand) ontbreekt.');
  }

  // Zonder "identity" zoekt electron-builder het Developer ID-certificaat uit CSC_LINK (niet "-").
  const { identity: _adhoc, ...mac } = base.mac;
  const entitlements = 'build/entitlements.mac.plist';
  return {
    ...base,
    mac: {
      ...mac,
      hardenedRuntime: true, // verplicht voor notariseren
      entitlements,
      entitlementsInherit: entitlements,
      notarize: true,
    },
  };
}

// electron-builder roept een geëxporteerde functie aan; buildConfig is er voor de tests.
module.exports = () => buildConfig(process.env);
module.exports.buildConfig = buildConfig;
