'use strict';
// Inloggen zonder zelf een terminal te openen: een klein script start `claude auth login` in
// Terminal (Mac) of een opdrachtvenster (Windows); de browser opent dan de inlogpagina van Claude.
// Na het inloggen pakt de widget het nieuwe token zelf op. main/claude.js opent het script.

const fs = require('fs');
const path = require('path');

const LOGIN_COMMAND = 'claude auth login --claudeai';
const INSTALL_HINT = 'Installeer het via https://claude.com/claude-code en probeer het opnieuw.';
const DONE = 'Gelukt. Je kunt dit venster sluiten; de widget werkt binnen een minuut weer.';

const MAC = `#!/bin/zsh
export PATH="$HOME/.local/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin:$PATH"
clear
echo "Claude Meter: inloggen bij Claude"
echo
if ! command -v claude >/dev/null 2>&1; then
  echo "Claude Code staat niet op deze Mac. ${INSTALL_HINT}"
  exit 1
fi
echo "Je browser opent zo de inlogpagina. Log in met je Claude-abonnement."
echo
${LOGIN_COMMAND} && echo && echo "${DONE}"
`;

// Opdrachtvenster (cmd): Windows-regeleinden, `call` omdat claude een .cmd of .exe kan zijn.
const WIN = [
  '@echo off',
  'title Claude Meter - inloggen',
  'echo Claude Meter: inloggen bij Claude',
  'echo.',
  `where claude >nul 2>nul || (echo Claude Code staat niet op deze computer. ${INSTALL_HINT} & pause & exit /b 1)`,
  'echo Je browser opent zo de inlogpagina. Log in met je Claude-abonnement.',
  'echo.',
  `call ${LOGIN_COMMAND} && (echo. & echo ${DONE})`,
  'pause',
  '',
].join('\r\n');

// Script voor dit besturingssysteem, of null (Linux: geen knop nodig, zelf typen).
function loginScript(platform) {
  if (platform === 'darwin') return { name: 'inloggen.command', content: MAC, mode: 0o755 };
  if (platform === 'win32') return { name: 'inloggen.cmd', content: WIN, mode: 0o644 };
  return null;
}

// Schrijft het script in dir en geeft het pad terug (null als er geen script is).
function writeLoginScript(dir, platform) {
  const script = loginScript(platform);
  if (!script) return null;
  const file = path.join(dir, script.name);
  fs.writeFileSync(file, script.content, { mode: script.mode });
  fs.chmodSync(file, script.mode); // bestond het al, dan geldt mode hierboven niet
  return file;
}

module.exports = { loginScript, writeLoginScript, LOGIN_COMMAND };
