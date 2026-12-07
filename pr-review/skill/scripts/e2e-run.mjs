#!/usr/bin/env node
/**
 * pr-review — executor do teste funcional (Playwright). Não usa IA.
 *
 * Uso (na raiz do repositório, com a branch revisada em checkout):
 *   node .github/skills/pr-review/scripts/e2e-run.mjs <branch> [--porta=4200] [--manter-servidor]
 *
 * - Na primeira vez instala @playwright/test, @axe-core/playwright e o Chromium em .ai/e2e/ (fora do package.json do time).
 * - Sobe o app definido em .ai/pr-review.config.json (e2e.angularProjeto ou e2e.comando) se a porta não estiver respondendo.
 * - Roda .ai/e2e/tests/<branch>.spec.ts em modo headless e grava um resumo curto em .ai/e2e/resultados/<branch>.md
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carregarConfig } from './config.mjs';

const args = process.argv.slice(2);
const branch = args.find((a) => !a.startsWith('--'));
const portaArg = args.find((a) => a.startsWith('--porta='));
const manterServidor = args.includes('--manter-servidor');
if (!branch) { console.error('Uso: e2e-run.mjs <branch> [--porta=4200] [--manter-servidor]'); process.exit(2); }

const WIN = process.platform === 'win32';
const aqui = path.dirname(fileURLToPath(import.meta.url));
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const atual = execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8' }).trim();
const CFG = carregarConfig(root);
const E2E = CFG.e2e || {};
const porta = Number(portaArg ? portaArg.split('=')[1] : E2E.porta || 4200);
const nomeSeguro = branch.replace(/^origin\//, '').replace(/[\\/]/g, '__');
const dir = path.join(root, '.ai', 'e2e');
const spec = path.join(dir, 'tests', `${nomeSeguro}.spec.ts`);
const resDir = path.join(dir, 'resultados');
const resumoMd = path.join(resDir, `${nomeSeguro}.md`);
const relatorioJson = path.join(resDir, `${nomeSeguro}.json`);
const log = (m) => console.log(`[e2e] ${m}`);

function falhaAmbiente(motivo, detalhe = '') {
  fs.mkdirSync(resDir, { recursive: true });
  fs.writeFileSync(resumoMd, `# Teste funcional: ${branch}\n\n**Status:** NÃO EXECUTADO (ambiente)\n\n**Motivo:** ${motivo}\n\n${detalhe ? '```\n' + detalhe.slice(-3000) + '\n```\n' : ''}`);
  log(`NÃO EXECUTADO: ${motivo}`); log(`resumo: ${path.relative(root, resumoMd)}`);
  process.exit(3);
}

if (atual !== branch.replace(/^origin\//, '')) falhaAmbiente(`a branch em checkout é "${atual}", não "${branch}". O teste funcional roda sobre o código em checkout.`);
if (!fs.existsSync(spec)) falhaAmbiente(`spec não encontrado: ${path.relative(root, spec)}`);

// ------------------------------------------------------------------ instalação (uma vez)
fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
fs.copyFileSync(path.join(aqui, '..', 'e2e', 'helpers.ts'), path.join(dir, 'tests', '_e2e.ts'));
// compatibilidade com specs antigos que importam './_ion'
fs.writeFileSync(path.join(dir, 'tests', '_ion.ts'), "export * from './_e2e';\n");
if (!fs.existsSync(path.join(dir, 'package.json'))) {
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
    name: 'pr-review-e2e', private: true, type: 'module',
    devDependencies: { '@playwright/test': '^1.50.0', '@axe-core/playwright': '^4.10.0' },
  }, null, 2));
}
const cliPw = path.join(dir, 'node_modules', '@playwright', 'test', 'cli.js');
if (!fs.existsSync(cliPw) || !fs.existsSync(path.join(dir, 'node_modules', '@axe-core', 'playwright'))) {
  log('instalando Playwright e axe em .ai/e2e (só na primeira vez)...');
  const r = spawnSync(WIN ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, encoding: 'utf8', shell: WIN });
  if (r.status !== 0) falhaAmbiente('`npm install` falhou em .ai/e2e (rede/proxy?).', `${r.stdout || ''}\n${r.stderr || ''}`);
}
const marcaBrowser = path.join(dir, '.chromium-ok');
if (!fs.existsSync(marcaBrowser)) {
  log('baixando o Chromium do Playwright (só na primeira vez, ~150 MB)...');
  const r = spawnSync(process.execPath, [cliPw, 'install', 'chromium'], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) falhaAmbiente('não consegui baixar o Chromium (`playwright install chromium`).', `${r.stdout || ''}\n${r.stderr || ''}`);
  fs.writeFileSync(marcaBrowser, new Date().toISOString());
}

// ------------------------------------------------------------------ config do Playwright
fs.writeFileSync(path.join(dir, 'playwright.config.mjs'), `// gerado por e2e-run.mjs, não edite
export default {
  testDir: './tests',
  timeout: 30000,
  expect: { timeout: 7000 },
  retries: 1,
  workers: 1,
  reporter: [['json', { outputFile: ${JSON.stringify(relatorioJson)} }], ['line']],
  outputDir: ${JSON.stringify(path.join(resDir, 'artefatos', nomeSeguro))},
  use: {
    baseURL: 'http://localhost:${porta}',
    headless: true,
    viewport: { width: 1440, height: 900 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
};
`);

// ------------------------------------------------------------------ servidor
const respondendo = async () => { try { const r = await fetch(`http://localhost:${porta}/`); return r.ok; } catch { return false; } };
let servidor = null;
let logServidor = '';
async function subirServidor() {
  if (await respondendo()) { log(`reaproveitando servidor já aberto em localhost:${porta} (confirme que é o app desta branch)`); return; }
  const env = { ...process.env, NG_CLI_ANALYTICS: 'false' };
  if (E2E.comando) {
    // comando livre da config, ex.: "npm run start -- --port {porta}"
    const cmd = E2E.comando.replace('{porta}', String(porta));
    log(`subindo o app com: ${cmd}`);
    servidor = spawn(cmd, { cwd: root, env, shell: true });
  } else {
    const ng = path.join(root, 'node_modules', '@angular', 'cli', 'bin', 'ng.js');
    if (!fs.existsSync(ng)) falhaAmbiente('Angular CLI não encontrado em node_modules (rode `npm install` no projeto) e e2e.comando não foi definido na config.');
    const proj = E2E.angularProjeto ? [E2E.angularProjeto] : [];
    log(`subindo ng serve ${proj.join(' ') || '(projeto padrão)'} na porta ${porta} (pode levar 1–2 min na primeira compilação)...`);
    servidor = spawn(process.execPath, [ng, 'serve', ...proj, '--port', String(porta), '--no-open', '--no-hmr'], { cwd: root, env });
  }
  servidor.stdout.on('data', (d) => { logServidor = (logServidor + d).slice(-20000); });
  servidor.stderr.on('data', (d) => { logServidor = (logServidor + d).slice(-20000); });
  const limite = Date.now() + 300_000;
  while (Date.now() < limite) {
    if (servidor.exitCode !== null) break;
    if (/✘ \[ERROR\]|Application bundle generation failed|error TS\d+|NG\d{4}/.test(logServidor)) break;
    if (await respondendo()) { log('servidor pronto.'); return; }
    await new Promise((r) => setTimeout(r, 2000));
  }
  const erroCompilacao = /✘ \[ERROR\]|Application bundle generation failed|error TS\d+|NG\d{4}/.test(logServidor);
  pararServidor();
  if (erroCompilacao) {
    // Não é problema de ambiente: a branch não compila. Isso é achado Crítico para a revisão.
    fs.mkdirSync(resDir, { recursive: true });
    fs.writeFileSync(resumoMd, `# Teste funcional: ${branch}\n\n**Status:** FALHOU: o app não compila nesta branch\n\n\`\`\`\n${logServidor.replace(/\x1b\[[0-9;]*m/g, '').slice(-4000)}\n\`\`\`\n`);
    log('o app NÃO COMPILA nesta branch.'); log(`resumo: ${path.relative(root, resumoMd)}`);
    process.exit(1);
  }
  falhaAmbiente('o ng serve não respondeu em 5 minutos.', logServidor.replace(/\x1b\[[0-9;]*m/g, ''));
}
function pararServidor() {
  if (!servidor || manterServidor || servidor.exitCode !== null) return;
  if (WIN) spawnSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
  else servidor.kill('SIGTERM');
}
process.on('exit', pararServidor);
process.on('SIGINT', () => { pararServidor(); process.exit(130); });

// ------------------------------------------------------------------ execução
await subirServidor();
fs.mkdirSync(resDir, { recursive: true });
fs.rmSync(relatorioJson, { force: true });
log(`rodando ${path.relative(root, spec)}...`);
const run = spawnSync(process.execPath, [cliPw, 'test', `tests/${nomeSeguro}.spec.ts`, '--config', 'playwright.config.mjs'], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
pararServidor();

// ------------------------------------------------------------------ resumo curto (é o que a IA lê)
const semAnsi = (t) => String(t || '').replace(/\x1b\[[0-9;]*m/g, '');
if (!fs.existsSync(relatorioJson)) falhaAmbiente('o Playwright não gerou relatório (erro de sintaxe no spec?).', semAnsi(run.stdout) + '\n' + semAnsi(run.stderr));
const rel = JSON.parse(fs.readFileSync(relatorioJson, 'utf8'));
const testes = [];
(function andar(suites, trilha) {
  for (const s of suites || []) {
    const t2 = s.title && !s.title.endsWith('.spec.ts') ? [...trilha, s.title] : trilha;
    for (const sp of s.specs || []) for (const t of sp.tests || []) testes.push({ titulo: [...t2, sp.title].join(' › '), linha: sp.line, t });
    andar(s.suites, t2);
  }
})(rel.suites, []);
const st = { expected: 'passou', unexpected: 'falhou', flaky: 'instável', skipped: 'pulado' };
const cont = {}; for (const x of testes) cont[x.t.status] = (cont[x.t.status] || 0) + 1;
const out = [`# Teste funcional: ${branch}`, '',
  `**Status:** ${cont.unexpected ? 'FALHOU' : 'PASSOU'} · ✅ ${cont.expected || 0} passou · ❌ ${cont.unexpected || 0} falhou · ⚠️ ${cont.flaky || 0} instável · ⏭️ ${cont.skipped || 0} pulado`, '',
  '| teste | resultado |', '|---|---|'];
for (const x of testes) out.push(`| ${x.titulo.replace(/\|/g, '\\|')} (linha ${x.linha}) | ${st[x.t.status] || x.t.status} |`);
for (const x of testes.filter((y) => y.t.status !== 'expected' && y.t.status !== 'skipped')) {
  // no teste instável a última tentativa passou: mostra a tentativa que falhou
  const ult = [...x.t.results].reverse().find((r) => r.error || (r.errors || []).length) || x.t.results[x.t.results.length - 1] || {};
  out.push('', `## ${st[x.t.status]}: ${x.titulo}`, '', '```', semAnsi(ult.error?.message || (ult.errors || []).map((e) => e.message).join('\n')).split('\n').slice(0, 20).join('\n'), '```');
  for (const a of ult.attachments || []) {
    if (a.path && /screenshot|trace/.test(a.name)) out.push(`- ${a.name}: \`${path.relative(root, a.path).split(path.sep).join('/')}\``);
    if (a.name?.startsWith('axe-') && a.body) out.push(`- ${a.name}:`, '```', Buffer.from(a.body, 'base64').toString('utf8').slice(0, 1500), '```');
  }
}
// violações de a11y não graves (anexadas mesmo em testes que passaram)
const avisosAxe = testes.filter((x) => x.t.status === 'expected').flatMap((x) => (x.t.results.at(-1)?.attachments || []).filter((a) => a.name?.startsWith('axe-') && a.body).map((a) => `- ${x.titulo} › ${a.name}:\n\`\`\`\n${Buffer.from(a.body, 'base64').toString('utf8').slice(0, 800)}\n\`\`\``));
if (avisosAxe.length) out.push('', '## Avisos de acessibilidade (não graves)', ...avisosAxe);
fs.writeFileSync(resumoMd, out.join('\n') + '\n');
log(`${cont.unexpected ? 'FALHOU' : 'PASSOU'}: ${cont.expected || 0} ok, ${cont.unexpected || 0} falha(s), ${cont.flaky || 0} instável(is)`);
log(`resumo: ${path.relative(root, resumoMd)}`);
process.exit(cont.unexpected ? 1 : 0);
