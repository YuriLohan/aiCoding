/**
 * pr-review — configuração por projeto.
 *
 * Tudo o que muda de um repositório para outro fica em .ai/pr-review.config.json (local, fora do git).
 * Este módulo lê esse arquivo e completa o que faltar com valores detectados no próprio repositório
 * (angular.json, package.json, branch principal, arquivos de regras).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const ARQUIVO_CONFIG = path.join('.ai', 'pr-review.config.json');
export const ARQUIVO_PROJETO = path.join('.ai', 'pr-review.projeto.md');

const tryGit = (cwd, ...a) => { try { return execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const lerJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/^\s*\/\/.*$/gm, '')); } catch { return null; } };
const barra = (p) => (p ? p.replace(/\\/g, '/').replace(/^\.\//, '') : p);
const comBarraFinal = (p) => (p && !p.endsWith('/') ? `${p}/` : p);

/** Detecta a configuração olhando o repositório. Não grava nada. */
export function detectarConfig(root) {
  // branch principal
  let principal = (tryGit(root, 'symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD') || '').replace('refs/remotes/origin/', '');
  if (!principal) principal = ['main', 'master', 'develop'].find((b) => tryGit(root, 'rev-parse', '--verify', '--quiet', `origin/${b}`)) || 'main';

  // versão do Angular (desliga regras que a versão ainda não suporta)
  const pkg = lerJson(path.join(root, 'package.json')) || {};
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const ngMajor = Number(String(deps['@angular/core'] || '').replace(/[^\d.]/g, '').split('.')[0]) || null;
  const regrasDesativadas = [];
  if (ngMajor && ngMajor < 14) regrasDesativadas.push('R09');            // inject()
  if (ngMajor && ngMajor < 17) regrasDesativadas.push('R01', 'R04', 'R06'); // input()/output(), @if/@for, signals
  if (ngMajor && ngMajor < 19) regrasDesativadas.push('R03');            // standalone por padrão

  // projetos do angular.json
  const ng = lerJson(path.join(root, 'angular.json'));
  const projetos = Object.entries(ng?.projects || {}).map(([nome, p]) => ({ nome, tipo: p.projectType, src: barra(p.sourceRoot || path.posix.join(p.root || '', 'src')) }));
  const lib = projetos.find((p) => p.tipo === 'library');
  const apps = projetos.filter((p) => p.tipo === 'application');
  const existe = (rel) => rel && fs.existsSync(path.join(root, rel));

  let codigoPrincipal, apiPublica = null, estilosTokens = null, vitrine = [], e2e;
  if (lib) {
    codigoPrincipal = comBarraFinal(existe(`${lib.src}/lib`) ? `${lib.src}/lib` : lib.src);
    apiPublica = ['public-api.ts', 'public_api.ts', 'index.ts'].map((f) => `${lib.src}/${f}`).find(existe) || null;
    estilosTokens = existe(`${lib.src}/styles`) ? comBarraFinal(`${lib.src}/styles`) : null;
    const demo = apps[0];
    vitrine = demo ? [comBarraFinal(path.posix.dirname(demo.src) === '.' ? demo.src : path.posix.dirname(demo.src))] : [];
    e2e = { habilitado: Boolean(demo), angularProjeto: demo?.nome || null, comando: null, porta: 4200, galeria: demo ? comBarraFinal(demo.src) : null };
  } else {
    const app = apps[0];
    codigoPrincipal = comBarraFinal(app ? (existe(`${app.src}/app`) ? `${app.src}/app` : app.src) : 'src');
    e2e = { habilitado: Boolean(app), angularProjeto: app?.nome || null, comando: null, porta: 4200, galeria: null };
  }
  if (!estilosTokens) estilosTokens = ['src/styles', 'src/theme', 'src/assets/styles'].find(existe) || null;
  if (estilosTokens) estilosTokens = comBarraFinal(estilosTokens);

  // arquivos de regras do projeto que a revisão deve respeitar
  const regras = [];
  for (const f of ['CLAUDE.md', 'AGENTS.md', '.github/copilot-instructions.md']) if (existe(f)) regras.push(f);
  for (const d of ['.cursor/rules', '.agent/rules', '.github/instructions']) {
    if (existe(d)) for (const f of fs.readdirSync(path.join(root, d))) if (/\.(md|mdc)$/.test(f)) regras.push(`${d}/${f}`);
  }

  // comando de testes
  let testes = null;
  if (deps.jest) testes = 'npx jest --silent --testPathPatterns={alvo}';
  else if (deps.vitest) testes = 'npx vitest run {alvo}';
  else if (deps.karma) testes = 'npx ng test --watch=false --include=**/{alvo}*.spec.ts';

  return {
    nome: path.basename(root),
    branchPrincipal: principal,
    hierarquia: {
      padraoTask: '^[A-Z][A-Z0-9]+-\\d+$',
      paisPermitidos: { 'release/': ['{principal}'], 'feature/': ['release/', '{principal}'] },
    },
    angularMajor: ngMajor,
    codigoPrincipal,
    apiPublica,
    estilosTokens,
    altoRisco: ['package.json', ...(apiPublica ? [apiPublica] : [])],
    vitrine,
    excluir: [],
    resumirComoContagem: [],
    regrasDesativadas,
    regrasDoProjeto: regras,
    testes,
    e2e,
  };
}

/** Lê .ai/pr-review.config.json e completa com o que foi detectado. */
export function carregarConfig(root) {
  const detectado = detectarConfig(root);
  const arq = path.join(root, ARQUIVO_CONFIG);
  const doArquivo = fs.existsSync(arq) ? lerJson(arq) : null;
  if (fs.existsSync(arq) && !doArquivo) throw new Error(`${ARQUIVO_CONFIG} não é um JSON válido.`);
  const cfg = { ...detectado, ...(doArquivo || {}) };
  cfg.hierarquia = { ...detectado.hierarquia, ...(doArquivo?.hierarquia || {}) };
  cfg.e2e = { ...detectado.e2e, ...(doArquivo?.e2e || {}) };
  cfg._origem = doArquivo ? ARQUIVO_CONFIG : 'detecção automática (sem arquivo de config)';
  return cfg;
}
