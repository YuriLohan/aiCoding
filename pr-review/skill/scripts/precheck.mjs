#!/usr/bin/env node
/**
 * pr-review — Etapa 1: pré-checagem determinística (sem IA, custo zero de tokens).
 *
 * Uso (na raiz do repositório):
 *   node .github/skills/pr-review/scripts/precheck.mjs [branch] [base=<branch>] [destino=task|feature|release] [--completa] [--funcional] [--sem-fetch]
 *
 * Saída: .ai/responses/.cache/<branch>/context.md  (+ diff-compacto.diff e diff.diff)
 * Requisitos: git e Node 18+. Sem dependências externas. Funciona no Windows (PowerShell/CMD) e no Linux/macOS.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { carregarConfig } from './config.mjs';

// ---------------------------------------------------------------- argumentos
const argv = process.argv.slice(2);
const opts = { branch: null, base: null, destino: null, completa: false, fetch: true, funcional: false };
for (const a of argv) {
  if (a === '--completa') opts.completa = true;
  else if (a === '--sem-fetch') opts.fetch = false;
  else if (a === '--funcional') opts.funcional = true;
  else if (a.startsWith('base=')) opts.base = a.slice(5).replace(/^origin\//, '');
  else if (a.startsWith('destino=')) opts.destino = a.slice(8);
  else if (!a.startsWith('-')) opts.branch = a.replace(/^origin\//, '');
}

// ---------------------------------------------------------------- helpers git
const MAXBUF = 512 * 1024 * 1024;
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: MAXBUF, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\s+$/, '');
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const refExists = (r) => tryGit('rev-parse', '--verify', '--quiet', `${r}^{commit}`) !== null;
const isAncestor = (a, b) => { try { execFileSync('git', ['merge-base', '--is-ancestor', a, b], { stdio: 'ignore' }); return true; } catch { return false; } };
const short = (sha) => (sha || '').slice(0, 7);

const root = tryGit('rev-parse', '--show-toplevel');
if (!root) { console.error('ERRO: execute este script dentro de um repositório git.'); process.exit(1); }
process.chdir(root);
let CFG;
try { CFG = carregarConfig(root); } catch (e) { console.error(`ERRO: ${e.message}`); process.exit(1); }
const PRINCIPAL = CFG.branchPrincipal;
const LIB_DIR = CFG.codigoPrincipal;
const API = CFG.apiPublica;
const desligada = new Set(CFG.regrasDesativadas || []);
const casaPrefixo = (f, lista) => (lista || []).some((p) => (p.includes('*') ? new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + '$').test(f) : f === p || f.startsWith(p)));

const avisos = [];
if (opts.fetch) {
  if (tryGit('fetch', '--quiet', '--prune', 'origin') === null) avisos.push('`git fetch` falhou (sem rede?). Usando as refs locais, que podem estar desatualizadas.');
}

// ---------------------------------------------------------------- branch revisada
const atual = tryGit('branch', '--show-current') || '';
const branch = opts.branch || atual;
if (!branch) { console.error('ERRO: HEAD destacado. Informe a branch: precheck.mjs <branch>'); process.exit(1); }
const revisandoAtual = branch === atual;
let headRef;
if (revisandoAtual) headRef = 'HEAD';
else if (refExists(`refs/heads/${branch}`)) headRef = `refs/heads/${branch}`;
else if (refExists(`origin/${branch}`)) headRef = `origin/${branch}`;
else { console.error(`ERRO: branch "${branch}" não encontrada (local nem origin).`); process.exit(1); }
const headSha = git('rev-parse', headRef);

if (refExists(`origin/${branch}`)) {
  const [atras, frente] = git('rev-list', '--left-right', '--count', `origin/${branch}...${headSha}`).split(/\s+/).map(Number);
  if (frente > 0) avisos.push(`A cópia local tem ${frente} commit(s) que ainda não estão em origin/${branch} (não enviados). A revisão inclui esses commits.`);
  if (atras > 0) avisos.push(`origin/${branch} tem ${atras} commit(s) que você não tem localmente. Faça \`git pull\` se quiser revisar a versão do PR.`);
}

// ---------------------------------------------------------------- branch-mãe
const RE_TASK = new RegExp(CFG.hierarquia.padraoTask);
const PREFIXOS = ['release/', 'feature/', 'support/', 'hotfix/', 'develop'];
const PADRAO_CANDIDATA = { test: (n) => n === PRINCIPAL || PREFIXOS.some((p) => n.startsWith(p)) || RE_TASK.test(n) };
// Ticket com número maior que o da branch revisada (ex.: DSJA-76 vs DSJA-75) provavelmente foi criado
// A PARTIR dela (branch empilhada filha), não é a mãe. Essas candidatas vão para o fim da fila.
const ticket = (n) => { const m = /([A-Z][A-Z0-9]+)-(\d+)/.exec(n); return m ? { k: m[1], n: Number(m[2]) } : null; };
const tBranch = ticket(branch);
const suspeitaFilha = (n) => { const t = ticket(n); return tBranch && t && t.k === tBranch.k && t.n > tBranch.n ? 1 : 0; };
const rank = (n) => (RE_TASK.test(n) ? 0 : n.startsWith('feature/') ? 1 : n.startsWith('release/') ? 2 : n.startsWith('support/') ? 3 : 4);

// Hierarquia (config.hierarquia.paisPermitidos). Padrão: task -> feature/* -> release/* -> principal.
// Ex.: { "release/": ["{principal}"], "feature/": ["release/", "{principal}"] }
const permitida = (n) => {
  for (const [prefixo, pais] of Object.entries(CFG.hierarquia.paisPermitidos || {})) {
    if (!branch.startsWith(prefixo)) continue;
    return pais.map((x) => x.replace('{principal}', PRINCIPAL)).some((x) => (x.endsWith('/') ? n.startsWith(x) : n === x));
  }
  return true;
};
function candidatas() {
  const refs = git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin').split('\n')
    .map((r) => r.replace(/^origin\//, '')).filter((n) => n && n !== 'HEAD' && n !== 'origin' && n !== branch && PADRAO_CANDIDATA.test(n) && permitida(n));
  const res = [];
  for (const nome of refs) {
    const ref = `origin/${nome}`;
    if (isAncestor(headSha, ref)) continue; // contém a branch revisada => é filha/igual, não mãe
    const mb = tryGit('merge-base', headSha, ref);
    if (!mb) continue;
    const dist = Number(git('rev-list', '--count', `${mb}..${headSha}`));
    if (dist === 0) continue;
    const frente = Number(git('rev-list', '--count', `${mb}..${ref}`));
    res.push({ nome, mb, dist, frente, filha: suspeitaFilha(nome) });
  }
  return res.sort((a, b) => a.filha - b.filha || a.dist - b.dist || a.frente - b.frente || rank(a.nome) - rank(b.nome));
}

function baseDoReflog() {
  if (!refExists(`refs/heads/${branch}`)) return null;
  const linhas = tryGit('reflog', 'show', '--format=%gs', `refs/heads/${branch}`);
  if (!linhas) return null;
  const criacao = linhas.split('\n').pop();
  const m = /^branch: Created from (.+)$/.exec(criacao || '');
  if (!m) return null;
  const nome = m[1].replace(/^refs\/remotes\//, '').replace(/^refs\/heads\//, '').replace(/^origin\//, '');
  // "Created from origin/<a própria branch>" acontece no checkout de branch remota: não indica a mãe.
  if (/HEAD|[~^:]/.test(nome) || nome === branch || /^[0-9a-f]{7,40}$/.test(nome)) return null;
  // só aceita nome de branch (não "HEAD~3", tag ou sha)
  return refExists(`origin/${nome}`) || refExists(`refs/heads/${nome}`) ? nome : null;
}

const ranking = candidatas();
let base, origemBase;
if (opts.base) { base = opts.base; origemBase = 'informada no comando'; }
else if ((base = baseDoReflog()) && permitida(base)) origemBase = 'reflog (de onde a branch foi criada)';
else if (ranking.length) { base = ranking[0].nome; origemBase = 'detecção automática (ancestral mais próximo)'; }
else { console.error('ERRO: não consegui detectar a branch-mãe. Informe com base=<branch>.'); process.exit(1); }
const baseRef = refExists(`origin/${base}`) ? `origin/${base}` : base;
if (!refExists(baseRef)) { console.error(`ERRO: base "${base}" não existe.`); process.exit(1); }
const mergeBase = git('merge-base', headSha, baseRef);
if (!opts.base && ranking.length > 1 && ranking[0].dist === ranking[1].dist && ranking[0].nome === base) {
  avisos.push(`Empate na detecção da base entre \`${ranking[0].nome}\` e \`${ranking[1].nome}\`. Confirme com o autor ou use base=<branch>.`);
}

// ---------------------------------------------------------------- nível de rigor
let destino = opts.destino;
if (!destino) {
  if (branch.startsWith('release/')) destino = 'release';
  else if (branch.startsWith('feature/') && base.startsWith('release/')) destino = 'feature';
  else if (base === PRINCIPAL && !RE_TASK.test(branch)) destino = 'feature'; // PR comum direto para a principal
  else destino = 'task';
}

// ---------------------------------------------------------------- revisão incremental
const nomeSeguro = branch.replace(/[\\/]/g, '__');
const respDir = path.join(root, '.ai', 'responses');
const respFile = path.join(respDir, `${nomeSeguro}.md`);
let modo = 'completa', shaAnterior = null;
if (!opts.completa && fs.existsSync(respFile)) {
  const txt = fs.readFileSync(respFile, 'utf8');
  const m = /^head_sha:\s*([0-9a-f]{7,40})/m.exec(txt);
  const baseAnt = (/^base:\s*(\S+)/m.exec(txt) || [])[1];
  if (m && baseAnt && baseAnt !== base) avisos.push(`A revisão anterior usou a base \`${baseAnt}\`; agora a base é \`${base}\`. Fazendo revisão completa.`);
  else if (m) {
    const ant = tryGit('rev-parse', '--verify', '--quiet', m[1]);
    // Sem commits novos: com --funcional, reaproveita a revisão anterior e roda só o teste funcional.
    if (ant && ant === headSha) modo = opts.funcional ? 'so-funcional' : 'sem-mudancas';
    else if (ant && isAncestor(ant, headSha)) { modo = 'incremental'; shaAnterior = ant; }
    else avisos.push('Revisão anterior encontrada, mas o histórico foi reescrito (rebase/force-push). Fazendo revisão completa.');
  }
}

// ---------------------------------------------------------------- diff
const EXCLUIR = ['**/*.svg', '**/*.png', '**/*.jpg', '**/*.jpeg', '**/*.gif', '**/*.ico', '**/*.woff', '**/*.woff2', '**/*.ttf',
  '**/package-lock.json', '**/*.lock', 'dist/**', '.ai/**', '.github/skills/**', '.github/agents/**',
  ...(CFG.excluir || []), ...(CFG.resumirComoContagem || []).map((r) => `${r.caminho.replace(/\/$/, '')}/**`)];
// Pastas de dados (ex.: ícones SVG em .ts) não são revisadas linha a linha; entram só como contagem.
const CONTAGENS = CFG.resumirComoContagem || [];
const pathspec = ['--', '.', ...EXCLUIR.map((g) => `:(exclude,glob)${g}`)];

const arquivosBranch = new Set(git('diff', '--name-only', mergeBase, headSha, ...pathspec).split('\n').filter(Boolean));
const de = modo === 'incremental' ? shaAnterior : mergeBase;
// No modo incremental, só olhamos arquivos que fazem parte da branch (evita ruído de merges vindos da base).
const escopo = modo === 'incremental'
  ? git('diff', '--name-only', de, headSha, ...pathspec).split('\n').filter((f) => f && arquivosBranch.has(f))
  : [...arquivosBranch];
const ps = escopo.length ? ['--', ...escopo] : null;

const nameStatus = new Map();
const numstat = new Map();
if (ps) {
  for (const l of git('diff', '--name-status', '-M', de, headSha, ...ps).split('\n').filter(Boolean)) {
    const p = l.split('\t'); nameStatus.set(p[p.length - 1], p[0][0]);
  }
  for (const l of git('diff', '--numstat', '-M', de, headSha, ...ps).split('\n').filter(Boolean)) {
    const [a, r, ...f] = l.split('\t'); const nome = f.join('\t').replace(/.*=> /, '').replace(/[{}]/g, '');
    numstat.set(nome, { add: a === '-' ? 0 : +a, del: r === '-' ? 0 : +r });
  }
}
const resumosContagem = CONTAGENS.map((r) => {
  const c = { nome: r.nome || r.caminho, A: 0, M: 0, D: 0 };
  for (const l of (tryGit('diff', '--name-status', modo === 'incremental' ? shaAnterior : mergeBase, headSha, '--', r.caminho) || '').split('\n').filter(Boolean)) {
    const st = l[0]; if (st in c) c[st]++; else c.M++;
  }
  return c;
});
const diffCompacto = ps ? git('diff', '-U0', '-M', de, headSha, ...ps) : '';
const diffCompleto = ps ? git('diff', '-U6', '-M', de, headSha, ...ps) : '';

// linhas adicionadas com número de linha
const adicionadas = [];
const removidas = [];
{
  let arq = null, n = 0;
  for (const l of diffCompacto.split('\n')) {
    if (l.startsWith('+++ ')) { arq = l.startsWith('+++ b/') ? l.slice(6) : null; continue; }
    if (l.startsWith('--- ')) continue;
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { n = Number(h[1]); continue; }
    if (!arq) continue;
    if (l.startsWith('+')) { adicionadas.push({ arq, linha: n, txt: l.slice(1) }); n++; }
    else if (l.startsWith('-')) removidas.push({ arq, txt: l.slice(1) });
  }
}

// ---------------------------------------------------------------- regras por regex
const isSpec = (f) => /\.spec\.ts$/.test(f);
const isLibTs = (f) => /\.ts$/.test(f) && !isSpec(f) && !/\.stories\.ts$/.test(f);
const isHtml = (f) => /\.html$/.test(f);
const isScss = (f) => /\.scss$/.test(f) && !(CFG.estilosTokens && f.startsWith(CFG.estilosTokens));

const REGRAS = [
  { id: 'R01', sev: 'Importante', arq: isLibTs, re: /@(Input|Output)\s*\(/, msg: 'Decorator @Input/@Output. Use input()/output().', ref: 'Angular moderno › componentes' },
  { id: 'R02', sev: 'Importante', arq: isLibTs, re: /@(HostBinding|HostListener)\s*\(/, msg: '@HostBinding/@HostListener. Use `host: {}` no decorator.', ref: 'Angular moderno › componentes' },
  { id: 'R03', sev: 'Importante', arq: isLibTs, re: /standalone\s*:\s*true/, msg: '`standalone: true` já é o padrão (Angular 19+); remova.', ref: 'Angular moderno › componentes' },
  { id: 'R04', sev: 'Importante', arq: (f) => isHtml(f) || isLibTs(f), re: /\*ng(If|For|Switch)\b/, msg: 'Diretiva estrutural antiga. Use @if/@for/@switch.', ref: 'Angular moderno › componentes' },
  { id: 'R05', sev: 'Importante', arq: (f) => isHtml(f) || isLibTs(f), re: /\[?ng(Class|Style)\]?\s*=/, msg: 'ngClass/ngStyle. Use [class.x]/[style.x].', ref: 'Angular moderno › componentes' },
  { id: 'R06', sev: 'Importante', arq: isLibTs, re: /\.mutate\s*\(/, msg: '.mutate() em signal. Use .set()/.update().', ref: 'Angular › signals' },
  { id: 'R07', sev: 'Importante', arq: isLibTs, re: /(:\s*any\b|\bas any\b|<any>|any\[\])/, msg: 'Uso de `any`. Prefira tipo explícito ou `unknown`.', ref: 'TypeScript › tipagem' },
  { id: 'R08', sev: 'Importante', arq: isLibTs, re: /\bconsole\.(log|debug|info|warn)\s*\(/, msg: 'console.* esquecido no código.', ref: 'boa prática' },
  { id: 'R09', sev: 'Importante', arq: isLibTs, re: /constructor\s*\(\s*(private|public|protected|readonly)\b/, msg: 'Injeção via construtor. Use inject().', ref: 'Angular moderno › componentes' },
  { id: 'R10', sev: 'Importante', arq: isScss, re: /(#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\()/, msg: 'Cor fixa no SCSS. Use tokens/variáveis de tema.', ref: 'tema › tokens de design' },
  { id: 'R11', sev: 'Importante', arq: isHtml, re: /=>/, msg: 'Arrow function no template.', ref: 'Angular › templates' },
  { id: 'R12', sev: 'Importante', arq: isHtml, re: /new Date\(/, msg: '`new Date()` no template.', ref: 'Angular › templates' },
  { id: 'R13', sev: 'Importante', arq: (f) => isLibTs(f) || isHtml(f), re: /\bdebugger\b/, msg: '`debugger` esquecido.', ref: 'boa prática' },
  { id: 'R14', sev: 'Crítico', arq: isSpec, re: /\b(fit|fdescribe)\s*\(|\b(it|describe|test)\.only\s*\(/, msg: 'Teste focado (.only/fit): o Jest ignora todos os outros testes.', ref: 'testes' },
  { id: 'R15', sev: 'Importante', arq: isSpec, re: /\b(xit|xdescribe)\s*\(|\b(it|describe|test)\.skip\s*\(/, msg: 'Teste desativado (.skip/xit).', ref: 'testes' },
  { id: 'R16', sev: 'Verificar', arq: isLibTs, re: /\b(setTimeout|setInterval|requestAnimationFrame)\s*\(/, msg: 'Timer: confirme limpeza no destroy e que não gera teste instável.', ref: 'checklist › Vazamentos' },
  { id: 'R17', sev: 'Verificar', arq: isLibTs, re: /\.subscribe\s*\(/, msg: 'subscribe(): confirme takeUntilDestroyed/unsubscribe.', ref: 'checklist › Vazamentos' },
  { id: 'R18', sev: 'Verificar', arq: isLibTs, re: /(\bdocument\.|\bwindow\.)/, msg: 'Acesso direto a document/window. Prefira inject(DOCUMENT)/ElementRef/Renderer2.', ref: 'checklist › DOM' },
  { id: 'R19', sev: 'Verificar', arq: (f) => isLibTs(f) || isHtml(f), re: /(innerHTML|bypassSecurityTrust)/, msg: 'HTML dinâmico: risco de XSS.', ref: 'checklist › Segurança' },
  { id: 'R20', sev: 'Sugestão', arq: (f) => isLibTs(f) || isHtml(f) || isScss(f), re: /\b(TODO|FIXME|HACK)\b/, msg: 'TODO/FIXME novo.', ref: 'boa prática' },
];

const achados = [];
for (const a of adicionadas) {
  for (const r of REGRAS) {
    if (desligada.has(r.id)) continue;
    if (r.arq(a.arq) && r.re.test(a.txt)) achados.push({ id: r.id, sev: r.sev, arq: a.arq, linha: a.linha, msg: r.msg, ref: r.ref, trecho: a.txt.trim().slice(0, 110) });
  }
}

// ---------------------------------------------------------------- checagens estruturais
const LIB = { test: (f) => f.startsWith(LIB_DIR) };
const decorados = new Set((tryGit('grep', '-l', '-E', '@(Component|Directive|Injectable|Pipe)\\(', headSha, '--', LIB_DIR) || '').split('\n').filter(Boolean).map((l) => l.replace(`${headSha}:`, '')));
const ehArtefato = (f) => LIB.test(f) && !isSpec(f) && (/\.(component|directive|service|pipe)\.ts$/.test(f) || decorados.has(f));
const mudou = new Set(nameStatus.keys());
for (const [f, st] of nameStatus) {
  if (st === 'D' || !ehArtefato(f)) continue;
  const spec = f.replace(/\.ts$/, '.spec.ts');
  const add = numstat.get(f)?.add ?? 0;
  if (!mudou.has(spec) && add >= 10) {
    const existe = tryGit('cat-file', '-e', `${headSha}:${spec}`) !== null;
    achados.push({ id: 'S01', sev: 'Verificar', arq: f, linha: null, msg: `+${add} linhas de lógica e o spec ${existe ? 'não foi alterado' : 'não existe'}.`, ref: 'checklist › Testes', trecho: '' });
  }
  if (st === 'A') {
    if (API && !desligada.has('S02') && !mudou.has(API)) achados.push({ id: 'S02', sev: 'Importante', arq: f, linha: null, msg: 'Arquivo novo e public-api.ts não foi alterado. Falta exportar?', ref: 'API pública', trecho: '' });
    const srcNovo = tryGit('show', `${headSha}:${f}`) || '';
    if (/@Component\(/.test(srcNovo)) {
      const src = srcNovo;
      if (!desligada.has('S03') && !/ChangeDetectionStrategy\.OnPush/.test(src)) achados.push({ id: 'S03', sev: 'Importante', arq: f, linha: null, msg: 'Componente novo sem ChangeDetectionStrategy.OnPush.', ref: 'Angular moderno › componentes', trecho: '' });
    }
  }
}
for (const r of removidas) {
  if (API && r.arq === API && /^\s*export\b/.test(r.txt)) {
    achados.push({ id: 'S04', sev: 'Importante', arq: r.arq, linha: null, msg: `Export removido da API pública (breaking change?): \`${r.txt.trim()}\``, ref: 'checklist › API pública', trecho: '' });
  }
}
if (mudou.has('package.json')) achados.push({ id: 'S05', sev: 'Verificar', arq: 'package.json', linha: null, msg: 'Dependências alteradas.', ref: 'checklist › Dependências', trecho: '' });

// ---------------------------------------------------------------- galeria e agrupamento
// Código de vitrine/demo (config.vitrine) não vai para produção: violações de convenção lá viram Sugestão.
for (const a of achados) if (casaPrefixo(a.arq, CFG.vitrine) && a.sev === 'Importante') { a.sev = 'Sugestão'; a.msg += ' (vitrine)'; }
// Mesma regra repetida no mesmo arquivo vira uma linha só, com todas as linhas listadas.
{
  const grupos = new Map();
  for (const a of achados) {
    const k = `${a.id}|${a.arq}`;
    if (!grupos.has(k)) grupos.set(k, { ...a, linhas: [] });
    if (a.linha) grupos.get(k).linhas.push(a.linha);
  }
  achados.length = 0;
  for (const g of grupos.values()) {
    if (g.linhas.length > 1) { g.trecho = `${g.trecho} (+${g.linhas.length - 1} ocorrência(s))`; }
    achados.push(g);
  }
}

// ---------------------------------------------------------------- prettier (opcional)
let prettier = 'não executado';
const prettierBin = path.join(root, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
const formatavel = escopo.filter((f) => /\.(ts|html|scss|json|md)$/.test(f) && nameStatus.get(f) !== 'D' && fs.existsSync(path.join(root, f)));
if (!revisandoAtual) prettier = 'não executado (a branch revisada não é a que está em checkout)';
else if (!fs.existsSync(prettierBin)) prettier = 'não executado (prettier não instalado em node_modules)';
else if (formatavel.length) {
  try { execFileSync(process.execPath, [prettierBin, '--check', ...formatavel], { stdio: 'pipe', encoding: 'utf8' }); prettier = 'OK, todos os arquivos formatados'; }
  catch (e) {
    const fora = String(e.stdout || '').split('\n').filter((l) => l.startsWith('[warn] ') && !/Code style issues/.test(l)).map((l) => l.slice(7).trim());
    prettier = fora.length ? `${fora.length} arquivo(s) fora do padrão Prettier` : 'falhou ao executar';
    for (const f of fora) achados.push({ id: 'P01', sev: 'Sugestão', arq: f, linha: null, msg: 'Fora do padrão Prettier (rode `npx prettier --write`).', ref: '.prettierrc.json', trecho: '' });
  }
}

// ---------------------------------------------------------------- risco (dica para a triagem)
function risco(f) {
  const { add = 0, del = 0 } = numstat.get(f) || {};
  const tam = add + del;
  if (casaPrefixo(f, CFG.vitrine) || /\.stories\.ts$/.test(f) || /\.md$/.test(f)) return 'baixo';
  if (casaPrefixo(f, CFG.altoRisco)) return 'alto';
  if (ehArtefato(f) && tam >= 15) return 'alto';
  if (LIB.test(f) && /\.ts$/.test(f) && !isSpec(f) && tam >= 15) return 'alto';
  if (LIB.test(f) && isHtml(f) && tam >= 20) return 'alto';
  if (isSpec(f) || /\.scss$/.test(f)) return 'baixo';
  return 'médio';
}

// ---------------------------------------------------------------- galerias afetadas (para o teste funcional)
// Sobe a cadeia "quem usa este componente" até achar uma tela da galeria (config.e2e.galeria) que o exibe.
const lerHead = (f) => tryGit('show', `${headSha}:${f}`) || '';
const arquivosHead = git('ls-tree', '-r', '--name-only', headSha).split('\n');
const compsLib = new Map(); // arquivo com @Component/@Directive -> { seletores, template }
const comDecorator = new Set((tryGit('grep', '-l', '-E', '@(Component|Directive)\\(', headSha, '--', LIB_DIR) || '').split('\n').filter(Boolean).map((l) => l.replace(`${headSha}:`, '')));
for (const f of arquivosHead) {
  if (!LIB.test(f) || !comDecorator.has(f) || isSpec(f)) continue;
  const src = lerHead(f);
  const m = /selector\s*:\s*['"`]([^'"`]+)['"`]/.exec(src);
  if (!m) continue;
  const seletores = m[1].split(',').map((x) => x.trim()).filter(Boolean);
  const tUrl = (/templateUrl\s*:\s*['"`]([^'"`]+)['"`]/.exec(src) || [])[1];
  const htmlF = tUrl ? path.posix.join(path.posix.dirname(f), tUrl) : f.replace(/\.ts$/, '.html');
  const tpl = (arquivosHead.includes(htmlF) ? lerHead(htmlF) : '') + ((/template\s*:\s*`([\s\S]*?)`/.exec(src) || [])[1] || '');
  compsLib.set(f, { seletores, tpl, src });
}
const usaSeletor = (texto, sel) => sel.startsWith('[')
  ? new RegExp(`\\b${sel.slice(1, -1).replace(/[-]/g, '\\-')}\\b`).test(texto)
  : new RegExp(`<${sel.replace(/[-]/g, '\\-')}[\\s>/]`).test(texto);
function donos(f) {
  // componente(s) a que um arquivo alterado pertence
  if (compsLib.has(f)) return [f];
  const dir = path.posix.dirname(f);
  const base = path.posix.basename(f).replace(/^_/, '').replace(/\.(theme\.)?(component\.)?(ts|html|scss|css)$/, '');
  const mesmo = [...compsLib.keys()].filter((c) => path.posix.dirname(c) === dir && (path.posix.basename(c).startsWith(base + '.') ));
  if (mesmo.length) return mesmo;
  const nomeMod = path.posix.basename(f).replace(/\.ts$/, '');
  return [...compsLib.entries()].filter(([, v]) => new RegExp(`from\\s+['"][^'"]*/${nomeMod}['"]`).test(v.src)).map(([k]) => k);
}
const GALERIA = CFG.e2e?.galeria || null;
const galeriasTxt = GALERIA ? arquivosHead.filter((f) => f.startsWith(GALERIA) && /\.html$/.test(f)).map((f) => ({ f, txt: lerHead(f) })) : [];
const galerias = new Map(); // arquivo#seção -> { f, secao, seletores:Set, via:Set }
const seletoresDiretos = new Set();
const componentesAlterados = [];
{
  const visitados = new Set();
  const diretos = [...new Set(escopo.filter((f) => LIB.test(f) && !isSpec(f)).flatMap(donos))];
  componentesAlterados.push(...diretos);
  for (const c of diretos) for (const sel of compsLib.get(c).seletores) seletoresDiretos.add(sel);
  let fila = diretos.map((c) => ({ c, via: path.posix.basename(c).replace(/\.(component|directive)\.ts$/, '') }));
  while (fila.length) {
    const { c, via } = fila.shift();
    if (visitados.has(c)) continue; visitados.add(c);
    for (const sel of compsLib.get(c).seletores) {
      for (const g of galeriasTxt) {
        if (!usaSeletor(g.txt, sel)) continue;
        // título = <h2> mais próximo ANTES de cada uso (um arquivo pode ter várias seções)
        const reUso = sel.startsWith('[') ? new RegExp(`\\b${sel.slice(1, -1)}\\b`, 'g') : new RegExp(`<${sel}[\\s>/]`, 'g');
        for (const m of g.txt.matchAll(reUso)) {
          const antes = [...g.txt.slice(0, m.index).matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].pop();
          const secao = antes ? antes[1].replace(/\{\{[\s\S]*?\}\}|<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/[()]/g, '').trim() : '(sem título h2)';
          const k = `${g.f}#${secao}`;
          if (!galerias.has(k)) galerias.set(k, { f: g.f, secao, seletores: new Set(), via: new Set() });
          galerias.get(k).seletores.add(sel); galerias.get(k).via.add(via);
        }
      }
      for (const [outro, v] of compsLib) if (outro !== c && !visitados.has(outro) && usaSeletor(v.tpl, sel)) fila.push({ c: outro, via });
    }
  }
}
const mudouLib = escopo.some((f) => LIB.test(f) && !isSpec(f) && /\.(ts|html|scss)$/.test(f));
let funcional;
if (!CFG.e2e?.habilitado) funcional = 'desabilitado (config e2e.habilitado = false)';
else if (!mudouLib) funcional = 'não se aplica (nenhuma mudança visual no código principal)';
else if (GALERIA && !galerias.size) funcional = 'sem cenário: nenhuma tela da galeria exibe os componentes alterados';
else if (opts.funcional) funcional = 'sim (pedido com --funcional)';
else if (destino !== 'task') funcional = `sim (automático para destino ${destino})`;
else funcional = 'opcional (rode com --funcional)';

// ---------------------------------------------------------------- escrita
const cacheDir = path.join(respDir, '.cache', nomeSeguro);
fs.mkdirSync(cacheDir, { recursive: true });
fs.writeFileSync(path.join(cacheDir, 'diff-compacto.diff'), diffCompacto);
fs.writeFileSync(path.join(cacheDir, 'diff.diff'), diffCompleto);

const totAdd = [...numstat.values()].reduce((s, x) => s + x.add, 0);
const totDel = [...numstat.values()].reduce((s, x) => s + x.del, 0);
const tokCompacto = Math.round(Buffer.byteLength(diffCompacto) / 4);
const tokCompleto = Math.round(Buffer.byteLength(diffCompleto) / 4);
const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const pipe = (s) => String(s).replace(/\|/g, '\\|');
const ordemSev = { 'Crítico': 0, 'Importante': 1, 'Verificar': 2, 'Sugestão': 3 };
achados.sort((a, b) => ordemSev[a.sev] - ordemSev[b.sev] || a.arq.localeCompare(b.arq) || (a.linha ?? 0) - (b.linha ?? 0));

const out = [];
out.push(`# Contexto da revisão: ${branch}`, '');
out.push('| Campo | Valor |', '|---|---|');
out.push(`| branch | \`${branch}\` |`, `| head_sha | \`${headSha}\` |`);
out.push(`| base | \`${base}\` (${origemBase}) |`, `| merge_base | \`${mergeBase}\` |`);
out.push(`| destino (rigor) | **${destino}** |`, `| modo | **${modo}**${shaAnterior ? ` (desde \`${short(shaAnterior)}\`)` : ''} |`);
out.push(`| arquivos | ${escopo.length} (+${totAdd} / -${totDel}) |`);
out.push(`| tokens estimados | diff compacto ~${tokCompacto} · diff com contexto ~${tokCompleto} |`);
out.push(`| config | ${CFG._origem} |`);
out.push(`| comando de testes | ${CFG.testes ? '`' + CFG.testes + '`' : 'não definido'} |`);
out.push(`| prettier | ${prettier} |`);
out.push(`| teste funcional | ${funcional} |`);
for (const c of resumosContagem) if (c.A + c.M + c.D) out.push(`| ${c.nome} (não lidos) | ${c.A} novos · ${c.M} alterados · ${c.D} removidos |`);
out.push(`| arquivo de resposta | \`${rel(respFile)}\` ${fs.existsSync(respFile) ? '(já existe)' : '(novo)'} |`, '');
if (avisos.length) { out.push('## Avisos', ...avisos.map((a) => `- ${a}`), ''); }
if (!opts.base && ranking.length) {
  out.push('## Candidatas a branch-mãe', '| branch | commits até a branch revisada | commits à frente na candidata |', '|---|---|---|');
  for (const c of ranking.slice(0, 4)) out.push(`| \`${c.nome}\`${c.nome === base ? ' ✅' : ''}${c.filha ? ' (provável filha, ignorada)' : ''} | ${c.dist} | ${c.frente} |`);
  out.push('');
}
if (modo === 'sem-mudancas') out.push('> Nenhum commit novo desde a última revisão. Nada a revisar. (Para rodar só o teste funcional: --funcional; para refazer tudo: --completa.)', '');
if (modo === 'so-funcional') out.push('> Nenhum commit novo desde a última revisão. Reaproveite a revisão anterior e rode **só o teste funcional** (Etapa 4).', '');
out.push('## Arquivos', '| status | arquivo | + | - | risco (dica) |', '|---|---|---|---|---|');
for (const f of escopo) { const n = numstat.get(f) || { add: 0, del: 0 }; out.push(`| ${nameStatus.get(f) || 'M'} | \`${f}\` | ${n.add} | ${n.del} | ${risco(f)} |`); }
if (galerias.size) {
  // "direto" = a seção exibe o próprio componente alterado; "indireto" = ele aparece dentro de outro componente.
  const linhas = [...galerias.values()].map((g) => ({ ...g, direto: [...g.seletores].some((x) => seletoresDiretos.has(x)) }))
    .sort((a, b) => Number(b.direto) - Number(a.direto) || a.seletores.size - b.seletores.size);
  const MAXG = 8;
  out.push('', '## Galerias afetadas (teste funcional)', '| seção (h2) | uso | arquivo | seletores exibidos | componentes alterados por trás |', '|---|---|---|---|---|');
  for (const g of linhas.slice(0, MAXG)) out.push(`| ${g.secao} | ${g.direto ? 'direto' : 'indireto'} | \`${g.f}\` | ${[...g.seletores].map((x) => '`' + x + '`').join(', ')} | ${[...g.via].join(', ')} |`);
  if (linhas.length > MAXG) out.push('', `> +${linhas.length - MAXG} outras seções usam esses componentes (omitidas; priorize as de uso direto).`);
}
if (!GALERIA && componentesAlterados.length && CFG.e2e?.habilitado) {
  out.push('', '## Componentes alterados (teste funcional)', 'Sem galeria configurada: o teste funcional precisa localizar a tela pelas rotas do app.', '| componente | seletor |', '|---|---|');
  for (const c of componentesAlterados.slice(0, 10)) out.push(`| \`${c}\` | ${compsLib.get(c).seletores.map((x) => '`' + x + '`').join(', ')} |`);
}
out.push('', `## Regras do projeto (ler na revisão profunda)`, ...(CFG.regrasDoProjeto?.length ? CFG.regrasDoProjeto.map((r) => `- \`${r}\``) : ['- nenhuma encontrada']));
if (fs.existsSync(path.join(root, '.ai', 'pr-review.projeto.md'))) out.push('- `.ai/pr-review.projeto.md` (checklist específico deste projeto)');
out.push('', `## Achados da pré-checagem (${achados.length})`);
if (!achados.length) out.push('Nenhum.');
else {
  out.push('| id | severidade | arquivo:linha | problema | regra | trecho |', '|---|---|---|---|---|---|');
  for (const a of achados) out.push(`| ${a.id} | ${a.sev} | \`${a.arq}${a.linhas && a.linhas.length ? ':' + a.linhas.join(',') : a.linha ? ':' + a.linha : ''}\` | ${pipe(a.msg)} | ${a.ref} | ${a.trecho ? '`' + pipe(a.trecho).replace(/`/g, "'") + '`' : ''} |`);
}
out.push('', '## Como ler o código', `- Diff compacto (só linhas alteradas): \`${rel(path.join(cacheDir, 'diff-compacto.diff'))}\``);
out.push(`- Diff com contexto (6 linhas): \`${rel(path.join(cacheDir, 'diff.diff'))}\``);
out.push(`- Mais contexto de um arquivo: \`git diff -U20 ${short(de)} ${short(headSha)} -- <arquivo>\``);
out.push(`- Arquivo inteiro na versão revisada: \`git show ${short(headSha)}:<arquivo>\``);
if (tokCompacto > 40000) out.push('', '> ⚠️ PR grande. Revise em lotes de arquivos de risco alto e registre isso no resumo.');
if (tokCompacto > 100000) {
  const porPasta = new Map();
  for (const [f, n] of numstat) { const d = f.split('/').slice(0, -1).join('/') || '.'; porPasta.set(d, (porPasta.get(d) || 0) + n.add + n.del); }
  const top = [...porPasta].sort((a, b) => b[1] - a[1]).slice(0, 3);
  out.push('', '> ⚠️ Diff muito grande. Pastas que mais pesam:', ...top.map(([d, n]) => `> - \`${d}\` (${n} linhas)`),
    '> Se forem dados gerados (ícones, traduções, fixtures), adicione em `resumirComoContagem` ou `excluir` no `.ai/pr-review.config.json`.');
  console.log('[pr-review] ⚠️ diff com mais de 100 mil tokens: veja no fim do context.md quais pastas adicionar à config antes de revisar.');
}
fs.writeFileSync(path.join(cacheDir, 'context.md'), out.join('\n') + '\n');

const cont = (s) => achados.filter((a) => a.sev === s).length;
console.log(`[pr-review] ${branch} ← base ${base} | destino ${destino} | modo ${modo} | ${escopo.length} arquivos (+${totAdd}/-${totDel}) | ~${tokCompacto} tokens (compacto)`);
console.log(`[pr-review] pré-checagem: ${cont('Crítico')} crítico, ${cont('Importante')} importante, ${cont('Verificar')} verificar, ${cont('Sugestão')} sugestão`);
console.log(`[pr-review] contexto: ${rel(path.join(cacheDir, 'context.md'))}`);
