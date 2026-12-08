#!/usr/bin/env node
/**
 * commit-msg: resume as mudanças STAGED num contexto curto para a IA sugerir a mensagem de commit.
 * Zero tokens: só git. Saída em stdout (a IA lê direto do terminal) e em .ai/commit/contexto.md.
 *
 * Uso: node .github/skills/commit-msg/scripts/staged.mjs [--max-tokens=6000]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const maxTok = Number((process.argv.find((a) => a.startsWith('--max-tokens=')) || '=6000').split('=')[1]);
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\s+$/, '');
const tryGit = (...a) => { try { return git(...a); } catch { return ''; } };

const root = tryGit('rev-parse', '--show-toplevel');
if (!root) { console.error('ERRO: rode dentro de um repositório git.'); process.exit(1); }
process.chdir(root);

const EXCLUIR = ['**/package-lock.json', '**/*.lock', '**/*.svg', '**/*.png', '**/*.jpg', '**/*.ico', '**/*.woff*', 'dist/**'];
const ps = ['--', '.', ...EXCLUIR.map((g) => `:(exclude,glob)${g}`)];
const status = tryGit('diff', '--cached', '--name-status', '-M').split('\n').filter(Boolean);
if (!status.length) { console.log('NADA STAGED: adicione arquivos com `git add` (ou pelo + no Source Control) antes de pedir a mensagem.'); process.exit(2); }
const num = tryGit('diff', '--cached', '--numstat', '-M').split('\n').filter(Boolean)
  .map((l) => { const [a, r, ...f] = l.split('\t'); return { f: f.join('\t'), add: +a || 0, del: +r || 0 }; });
const total = num.reduce((t, n) => ({ add: t.add + n.add, del: t.del + n.del }), { add: 0, del: 0 });

// áreas tocadas: as 2 primeiras pastas depois de src/lib (ou as 2 primeiras do caminho)
const area = (f) => { const p = f.split('/'); const i = p.indexOf('lib'); if (i >= 0 && p.length > i + 2) return p[i + 1]; return p.length > 1 ? path.dirname(f) : '(raiz)'; };
const areas = [...new Set(num.map((n) => area(n.f)))];
const tipos = {
  spec: num.filter((n) => /\.(spec|test)\.[tj]s$/.test(n.f)).length,
  estilo: num.filter((n) => /\.s?css$/.test(n.f)).length,
  template: num.filter((n) => /\.html$/.test(n.f)).length,
  doc: num.filter((n) => /\.mdx?$/.test(n.f)).length,
};

// diff com orçamento: -U2, e se estourar -U0, e se ainda estourar corta
const est = (s) => Math.ceil(s.length / 3.5);
let diff = tryGit('diff', '--cached', '-U2', '-M', ...ps), nota = '';
if (est(diff) > maxTok) { diff = tryGit('diff', '--cached', '-U0', '-M', ...ps); nota = 'diff reduzido para -U0'; }
if (est(diff) > maxTok) { diff = diff.slice(0, maxTok * 3.5); nota = 'diff truncado; use a lista de arquivos para o restante'; }

const branch = tryGit('branch', '--show-current');
const ticket = (/([A-Z][A-Z0-9]+-\d+)/.exec(branch) || [])[1] || '';
const autor = tryGit('config', 'user.name');
const meus = tryGit('log', '--no-merges', `--author=${autor}`, '--format=%s', '-15').split('\n').filter(Boolean);
const time = tryGit('log', '--no-merges', '--format=%s', '-15').split('\n').filter(Boolean);
const naoStaged = tryGit('diff', '--name-only').split('\n').filter(Boolean).length;

const alertas = [];
if (areas.length > 2) alertas.push(`staged toca ${areas.length} áreas (${areas.join(', ')}): considere dividir em commits menores`);
if (naoStaged) alertas.push(`${naoStaged} arquivo(s) modificados NÃO estão staged e não entram no commit`);
if (num.length > 25) alertas.push(`${num.length} arquivos staged: commit grande, a mensagem vai resumir`);

const md = `# Commit staged
branch: ${branch || '(detached)'}${ticket ? `  ·  ticket: ${ticket}` : ''}
tamanho: ${num.length} arquivo(s), +${total.add}/-${total.del}  ·  áreas: ${areas.join(', ')}
tipos: ${Object.entries(tipos).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(', ') || 'código'}
${alertas.length ? 'alertas:\n' + alertas.map((a) => `- ${a}`).join('\n') : ''}

## Arquivos
${status.map((l) => '- ' + l.replace(/\t/g, ' ')).join('\n')}

## Estilo: seus últimos commits
${(meus.length ? meus : time).map((s) => `- ${s}`).join('\n')}

## Diff staged${nota ? ` (${nota})` : ''}
\`\`\`diff
${diff}
\`\`\`
`;
const dir = path.join(root, '.ai', 'commit');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'contexto.md'), md);
console.log(md);
