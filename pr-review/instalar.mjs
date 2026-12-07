#!/usr/bin/env node
// Atalho antigo: instala só a pr-review. O instalador de verdade fica na raiz do aiCoding (instalar.mjs).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'instalar.mjs');
const r = spawnSync(process.execPath, [raiz, '--skills=pr-review', ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(r.status ?? 1);
