// Runs every tracked product/**/*.test.cjs that ci.yml does not name, so a new test file never waits for a
// change of the workflow. LAB_ONLY, no arguments. --list only prints them.
'use strict';
const { execFileSync, spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ci = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
const files = execFileSync('git', ['-C', root, 'ls-files', '-z', '--', 'product'], { encoding: 'utf8' }).split('\0')
  .filter((f) => f.endsWith('.test.cjs') && !ci.includes(f)).sort();

console.log(files.length ? files.join('\n') : 'every test file is named in ci.yml');
if (files.length && !process.argv.includes('--list')) process.exit(spawnSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit' }).status ?? 1);
