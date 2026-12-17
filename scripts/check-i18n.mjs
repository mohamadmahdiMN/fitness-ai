#!/usr/bin/env node
/**
 * Quality gate: verifies that en.json and fa.json have identical key sets,
 * non-empty values, and that every literal `t('...')` key used in src/ exists.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const localesDir = path.join(root, 'src', 'i18n', 'locales');
const en = JSON.parse(fs.readFileSync(path.join(localesDir, 'en.json'), 'utf8'));
const fa = JSON.parse(fs.readFileSync(path.join(localesDir, 'fa.json'), 'utf8'));

const flatten = (obj, prefix = '', acc = {}) => {
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, full, acc);
    else acc[full] = value;
  }
  return acc;
};

const enFlat = flatten(en);
const faFlat = flatten(fa);
const errors = [];

for (const key of Object.keys(enFlat)) {
  if (!(key in faFlat)) errors.push(`missing in fa.json: ${key}`);
  else if (typeof faFlat[key] !== 'string' || faFlat[key].trim() === '') errors.push(`empty fa.json value: ${key}`);
}
for (const key of Object.keys(faFlat)) {
  if (!(key in enFlat)) errors.push(`missing in en.json: ${key}`);
  else if (typeof enFlat[key] !== 'string' || enFlat[key].trim() === '') errors.push(`empty en.json value: ${key}`);
}

const files = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) walk(full);
    else if (/\.tsx?$/.test(entry)) files.push(full);
  }
};
walk(path.join(root, 'src'));

const usage = /(?:^|[^\w.])t\(\s*['"`]([A-Za-z0-9_.]+)['"`]/g;
const missing = new Set();
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  let match;
  while ((match = usage.exec(source))) {
    if (!(match[1] in enFlat)) missing.add(`${match[1]} (${path.relative(root, file)})`);
  }
}
for (const key of [...missing].sort()) errors.push(`used but not defined: ${key}`);

if (errors.length > 0) {
  console.error(`i18n check failed with ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`i18n check passed: ${Object.keys(enFlat).length} keys in parity (en = fa = used).`);
