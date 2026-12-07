#!/usr/bin/env node
/**
 * Instala as skills do aiCoding (Copilot no VS Code) num repositório, somente nesta máquina.
 *
 * Uso, a partir da RAIZ do repositório que vai receber as skills:
 *   node <caminho-do-aiCoding>/instalar.mjs [--skills=pr-review,pr-description] [--preset=<nome>] [--recriar-config] [--remover-antigo]
 *
 *   --skills=<lista>   quais instalar (padrão: todas). Ex.: --skills=pr-description
 *   --preset=<nome>    usa presets/<nome>.json (e presets/<nome>.projeto.md, se existir) em vez da detecção automática
 *   --recriar-config   sobrescreve .ai/pr-review.config.json (por padrão, uma config existente é mantida)
 *   --remover-antigo   apaga a instalação antiga ion-pr-review (skill e agentes), se existir
 *
 * Nada aqui vai para o git do projeto: tudo é adicionado em .git/info/exclude.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { detectarConfig, ARQUIVO_CONFIG, ARQUIVO_PROJETO } from './pr-review/skill/scripts/config.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const DISPONIVEIS = ['pr-review', 'pr-description'];
const args = process.argv.slice(2);
const skillsArg = (args.find((a) => a.startsWith('--skills=')) || '').split('=')[1];
const skills = skillsArg ? skillsArg.split(',').map((x) => x.trim()).filter(Boolean) : DISPONIVEIS;
const invalida = skills.find((x) => !DISPONIVEIS.includes(x));
if (invalida) { console.error(`ERRO: skill "${invalida}" não existe. Disponíveis: ${DISPONIVEIS.join(', ')}`); process.exit(1); }
const preset = (args.find((a) => a.startsWith('--preset=')) || '').split('=')[1] || null;
const recriar = args.includes('--recriar-config');
const removerAntigo = args.includes('--remover-antigo');
const caminhoArg = args.find((a) => !a.startsWith('--'));

let repo;
try { repo = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: path.resolve(caminhoArg || '.'), encoding: 'utf8' }).trim(); }
catch { console.error('ERRO: rode este comando dentro de um repositório git (ou passe o caminho do repositório).'); process.exit(1); }
if (path.resolve(repo) === path.resolve(aqui)) { console.error('ERRO: você está dentro do próprio aiCoding. Entre na pasta do projeto que vai receber a skill.'); process.exit(1); }

const ok = (m) => console.log(`  ✔ ${m}`);
const info = (m) => console.log(`  • ${m}`);
console.log(`\nInstalando ${skills.join(' + ')} em ${repo}\n`);

const instalarPr = skills.includes('pr-review');
const instalarDesc = skills.includes('pr-description');
const pastaSkill = (nome) => path.join(repo, '.github', 'skills', nome);
let agentes = [];

// 1. skills e agentes
if (instalarPr) {
  fs.rmSync(pastaSkill('pr-review'), { recursive: true, force: true });
  fs.cpSync(path.join(aqui, 'pr-review', 'skill'), pastaSkill('pr-review'), { recursive: true });
  ok('.github/skills/pr-review/  (SKILL.md, checklist.md, template.md, scripts/, e2e/)');
  fs.mkdirSync(path.join(repo, '.github', 'agents'), { recursive: true });
  agentes = fs.readdirSync(path.join(aqui, 'pr-review', 'agentes')).filter((f) => f.endsWith('.agent.md'));
  for (const a of agentes) { fs.copyFileSync(path.join(aqui, 'pr-review', 'agentes', a), path.join(repo, '.github', 'agents', a)); ok(`.github/agents/${a}`); }
}
if (instalarDesc) {
  fs.rmSync(pastaSkill('pr-description'), { recursive: true, force: true });
  fs.cpSync(path.join(aqui, 'pr-description', 'skill'), pastaSkill('pr-description'), { recursive: true });
  // config.mjs tem uma única fonte (pr-review); cada skill instalada recebe a sua cópia
  fs.copyFileSync(path.join(aqui, 'pr-review', 'skill', 'scripts', 'config.mjs'), path.join(pastaSkill('pr-description'), 'scripts', 'config.mjs'));
  ok('.github/skills/pr-description/  (SKILL.md, template.md, scripts/)');
}

// 2. configuração do projeto
fs.mkdirSync(path.join(repo, '.ai', 'responses'), { recursive: true });
const cfgArq = path.join(repo, ARQUIVO_CONFIG);
if (fs.existsSync(cfgArq) && !recriar) {
  info(`${ARQUIVO_CONFIG} já existe: mantido (use --recriar-config para refazer)`);
} else if (preset) {
  const p = path.join(aqui, 'pr-review', 'presets', `${preset}.json`);
  if (!fs.existsSync(p)) { console.error(`ERRO: preset "${preset}" não existe em presets/.`); process.exit(1); }
  fs.copyFileSync(p, cfgArq);
  ok(`${ARQUIVO_CONFIG} criado a partir do preset "${preset}"`);
} else {
  const cfg = detectarConfig(repo);
  fs.writeFileSync(cfgArq, JSON.stringify(cfg, null, 2) + '\n');
  ok(`${ARQUIVO_CONFIG} criado por detecção automática:`);
  info(`branch principal: ${cfg.branchPrincipal} · Angular: ${cfg.angularMajor ?? 'não encontrado'}`);
  info(`código principal: ${cfg.codigoPrincipal} · API pública: ${cfg.apiPublica ?? 'nenhuma (app)'}`);
  info(`vitrine/galeria: ${cfg.e2e.galeria ?? 'nenhuma (o teste funcional usa as rotas do app)'}`);
  info(`teste funcional: ${cfg.e2e.habilitado ? `sobe "${cfg.e2e.angularProjeto ?? 'ng serve'}" na porta ${cfg.e2e.porta}` : 'desabilitado (nenhum app no angular.json)'}`);
  info(`regras do projeto encontradas: ${cfg.regrasDoProjeto.length ? cfg.regrasDoProjeto.join(', ') : 'nenhuma'}`);
  if (cfg.regrasDesativadas.length) info(`regras desligadas pela versão do Angular: ${cfg.regrasDesativadas.join(', ')}`);
}
const projArq = path.join(repo, ARQUIVO_PROJETO);
const projPreset = preset ? path.join(aqui, 'pr-review', 'presets', `${preset}.projeto.md`) : null;
if (instalarPr && projPreset && fs.existsSync(projPreset) && (!fs.existsSync(projArq) || recriar)) {
  fs.copyFileSync(projPreset, projArq);
  ok(`${ARQUIVO_PROJETO} (checklist específico do projeto)`);
}
const descArq = path.join(repo, '.ai', 'pr-description.projeto.md');
const descPreset = preset ? path.join(aqui, 'pr-description', 'presets', `${preset}.projeto.md`) : null;
if (instalarDesc && descPreset && fs.existsSync(descPreset) && (!fs.existsSync(descArq) || recriar)) {
  fs.copyFileSync(descPreset, descArq);
  ok('.ai/pr-description.projeto.md (padrão de descrição do projeto)');
} else if (instalarDesc && fs.existsSync(descArq)) info('.ai/pr-description.projeto.md já existe: mantido');
const exArq = path.join(repo, '.ai', 'pr-description.exemplo.md');
const exPreset = preset ? path.join(aqui, 'pr-description', 'presets', `${preset}.exemplo.md`) : null;
if (instalarDesc && exPreset && fs.existsSync(exPreset) && (!fs.existsSync(exArq) || recriar)) {
  fs.copyFileSync(exPreset, exArq);
  ok('.ai/pr-description.exemplo.md (PR de referência do projeto)');
} else if (instalarDesc && fs.existsSync(exArq)) info('.ai/pr-description.exemplo.md já existe: mantido');

// 3. fora do git (só nesta máquina)
const exclude = path.join(repo, '.git', 'info', 'exclude');
fs.mkdirSync(path.dirname(exclude), { recursive: true });
const atual = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
const linhas = [...(instalarPr ? ['.github/skills/pr-review/'] : []), ...(instalarDesc ? ['.github/skills/pr-description/'] : []), ...agentes.map((a) => `.github/agents/${a}`), '.ai/'];
const faltando = linhas.filter((l) => !atual.split(/\r?\n/).includes(l));
if (faltando.length) fs.appendFileSync(exclude, `\n# aiCoding (skills locais, não versionadas)\n${faltando.join('\n')}\n`);
ok('.git/info/exclude: nada disso aparece no git status');

// 4. instalação antiga (ion-pr-review)
const antigos = [path.join(repo, '.github', 'skills', 'ion-pr-review'), ...['ion-pr-triage.agent.md', 'ion-pr-e2e.agent.md'].map((a) => path.join(repo, '.github', 'agents', a))].filter((p) => fs.existsSync(p));
if (instalarPr && antigos.length && removerAntigo) {
  for (const p of antigos) fs.rmSync(p, { recursive: true, force: true });
  ok('instalação antiga ion-pr-review removida (revisões em .ai/responses continuam valendo)');
} else if (instalarPr && antigos.length) {
  info('ATENÇÃO: a versão antiga ion-pr-review ainda está instalada. Rode de novo com --remover-antigo para não ter duas skills de revisão.');
}

console.log(`
Pronto. Próximos passos:
  1. Confira ${ARQUIVO_CONFIG}${instalarPr ? '' : ' (criado para a pr-description também)'}: pastas, branch principal, vitrine. É o único arquivo que muda de um projeto para outro.
  2. Recarregue o VS Code (Ctrl+Shift+P → "Developer: Reload Window").
  3. No chat do Copilot, em modo Agent:${instalarPr ? '  /pr-review' : ''}${instalarDesc ? '  /pr-description' : ''}
`);
