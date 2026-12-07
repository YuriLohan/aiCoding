#!/usr/bin/env node
/**
 * pr-description: coleta TUDO que a branch fez desde a branch-mãe e grava um contexto compacto
 * para a IA escrever a descrição da PR. Zero tokens: só git + regex.
 *
 * Uso: node .github/skills/pr-description/scripts/descricao.mjs [branch] [base=<branch>] [--sem-fetch]
 * Saída: .ai/descriptions/.cache/<branch>/contexto.md  (a IA lê só este arquivo)
 *
 * Diferença para a revisão: aqui NUNCA é incremental. A descrição cobre o trabalho inteiro da branch
 * (merge-base com a mãe até o HEAD), porque a PR é avaliada como um todo.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { carregarConfig } from './config.mjs';

const argv = process.argv.slice(2);
const opts = { branch: null, base: null, fetch: true };
for (const a of argv) {
  if (a === '--sem-fetch') opts.fetch = false;
  else if (a.startsWith('base=')) opts.base = a.slice(5).replace(/^origin\//, '');
  else if (!a.startsWith('-')) opts.branch = a.replace(/^origin\//, '');
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\s+$/, '');
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const refExists = (r) => tryGit('rev-parse', '--verify', '--quiet', `${r}^{commit}`) !== null;
const isAncestor = (a, b) => { try { execFileSync('git', ['merge-base', '--is-ancestor', a, b], { stdio: 'ignore' }); return true; } catch { return false; } };

const root = tryGit('rev-parse', '--show-toplevel');
if (!root) { console.error('ERRO: execute dentro de um repositório git.'); process.exit(1); }
process.chdir(root);
let CFG;
try { CFG = carregarConfig(root); } catch (e) { console.error(`ERRO: ${e.message}`); process.exit(1); }
const D = { idioma: 'pt-BR', maxTokensDiff: 40000, ...(CFG.descricao || {}) };
const PRINCIPAL = CFG.branchPrincipal;
const avisos = [];
if (opts.fetch && tryGit('fetch', '--quiet', '--prune', 'origin') === null) avisos.push('`git fetch` falhou (sem rede?). Usando refs locais, possivelmente desatualizadas.');

// ---------------------------------------------------------------- branch
const atual = tryGit('branch', '--show-current') || '';
const branch = opts.branch || atual;
if (!branch) { console.error('ERRO: HEAD destacado. Informe a branch.'); process.exit(1); }
const headRef = branch === atual ? 'HEAD' : refExists(`refs/heads/${branch}`) ? `refs/heads/${branch}` : refExists(`origin/${branch}`) ? `origin/${branch}` : null;
if (!headRef) { console.error(`ERRO: branch "${branch}" não encontrada.`); process.exit(1); }
const headSha = git('rev-parse', headRef);
if (refExists(`origin/${branch}`)) {
  const [atras, frente] = git('rev-list', '--left-right', '--count', `origin/${branch}...${headSha}`).split(/\s+/).map(Number);
  if (frente > 0) avisos.push(`Há ${frente} commit(s) locais ainda não enviados para origin/${branch}; a descrição os inclui.`);
  if (atras > 0) avisos.push(`origin/${branch} tem ${atras} commit(s) que você não tem localmente (git pull?).`);
} else avisos.push('A branch ainda não existe no origin (PR ainda não aberta ou branch não enviada).');

// ---------------------------------------------------------------- branch-mãe (mesma lógica da pr-review)
const RE_TASK = new RegExp(CFG.hierarquia.padraoTask);
const PREFIXOS = ['release/', 'feature/', 'support/', 'hotfix/', 'develop'];
const ticket = (n) => { const m = /([A-Z][A-Z0-9]+)-(\d+)/.exec(n); return m ? { k: m[1], n: Number(m[2]) } : null; };
const tB = ticket(branch);
const suspeitaFilha = (n) => { const t = ticket(n); return tB && t && t.k === tB.k && t.n > tB.n ? 1 : 0; };
const rank = (n) => (RE_TASK.test(n) ? 0 : n.startsWith('feature/') ? 1 : n.startsWith('release/') ? 2 : n.startsWith('support/') ? 3 : 4);
const permitida = (n) => {
  for (const [prefixo, pais] of Object.entries(CFG.hierarquia.paisPermitidos || {})) {
    if (!branch.startsWith(prefixo)) continue;
    return pais.map((x) => x.replace('{principal}', PRINCIPAL)).some((x) => (x.endsWith('/') ? n.startsWith(x) : n === x));
  }
  return true;
};
function candidatas() {
  const refs = git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin').split('\n')
    .map((r) => r.replace(/^origin\//, '')).filter((n) => n && n !== 'HEAD' && n !== 'origin' && n !== branch
      && (n === PRINCIPAL || PREFIXOS.some((p) => n.startsWith(p)) || RE_TASK.test(n)) && permitida(n));
  const res = [];
  for (const nome of refs) {
    const ref = `origin/${nome}`;
    if (isAncestor(headSha, ref)) continue;
    const mb = tryGit('merge-base', headSha, ref);
    if (!mb) continue;
    const dist = Number(git('rev-list', '--count', `${mb}..${headSha}`));
    if (dist === 0) continue;
    res.push({ nome, dist, frente: Number(git('rev-list', '--count', `${mb}..${ref}`)), filha: suspeitaFilha(nome) });
  }
  return res.sort((a, b) => a.filha - b.filha || a.dist - b.dist || a.frente - b.frente || rank(a.nome) - rank(b.nome));
}
function baseDoReflog() {
  if (!refExists(`refs/heads/${branch}`)) return null;
  const l = tryGit('reflog', 'show', '--format=%gs', `refs/heads/${branch}`);
  const m = /^branch: Created from (.+)$/.exec((l || '').split('\n').pop() || '');
  if (!m) return null;
  const nome = m[1].replace(/^refs\/(remotes|heads)\//, '').replace(/^origin\//, '');
  if (/HEAD|[~^:]/.test(nome) || nome === branch || /^[0-9a-f]{7,40}$/.test(nome)) return null;
  return refExists(`origin/${nome}`) || refExists(`refs/heads/${nome}`) ? nome : null;
}
const ranking = candidatas();
let base, origemBase;
if (opts.base) { base = opts.base; origemBase = 'informada no comando'; }
else if ((base = baseDoReflog()) && permitida(base)) origemBase = 'reflog (de onde a branch foi criada)';
else if (ranking.length) { base = ranking[0].nome; origemBase = 'detecção automática (ancestral mais próximo)'; }
else { console.error('ERRO: não consegui detectar a branch-mãe. Use base=<branch>.'); process.exit(1); }
const baseRef = refExists(`origin/${base}`) ? `origin/${base}` : base;
if (!refExists(baseRef)) { console.error(`ERRO: base "${base}" não existe.`); process.exit(1); }
if (!opts.base && ranking.length > 1 && ranking[0].nome === base && ranking[0].dist === ranking[1].dist)
  avisos.push(`Empate na detecção da base entre \`${ranking[0].nome}\` e \`${ranking[1].nome}\`. Confirme com base=<branch>.`);
const mergeBase = git('merge-base', headSha, baseRef);
const baseAvancou = Number(git('rev-list', '--count', `${mergeBase}..${baseRef}`));
if (baseAvancou > 0) avisos.push(`A base \`${base}\` tem ${baseAvancou} commit(s) que a branch ainda não incorporou. A descrição cobre só o que a branch fez; considere atualizar a branch antes de abrir/atualizar a PR.`);

// ---------------------------------------------------------------- arquivos (tudo desde o merge-base)
const EXCLUIR = ['**/*.svg', '**/*.png', '**/*.jpg', '**/*.jpeg', '**/*.gif', '**/*.ico', '**/*.woff', '**/*.woff2', '**/*.ttf',
  '**/package-lock.json', '**/*.lock', 'dist/**', '.ai/**', '.github/skills/**', '.github/agents/**',
  ...(CFG.excluir || []), ...(CFG.resumirComoContagem || []).map((r) => `${r.caminho.replace(/\/$/, '')}/**`)];
const pathspec = ['--', '.', ...EXCLUIR.map((g) => `:(exclude,glob)${g}`)];
const status = new Map();
for (const l of git('diff', '--name-status', '-M', mergeBase, headSha, ...pathspec).split('\n').filter(Boolean)) {
  const p = l.split('\t'); status.set(p[p.length - 1], p[0][0]);
}
const num = new Map();
for (const l of git('diff', '--numstat', '-M', mergeBase, headSha, ...pathspec).split('\n').filter(Boolean)) {
  const [a, r, ...f] = l.split('\t'); num.set(f.join('\t').replace(/.*=> /, '').replace(/[{}]/g, ''), { add: a === '-' ? 0 : +a, del: r === '-' ? 0 : +r });
}
const arquivos = [...status.keys()];
const contagens = (CFG.resumirComoContagem || []).map((r) => {
  const c = { nome: r.nome || r.caminho, A: 0, M: 0, D: 0 };
  for (const l of (tryGit('diff', '--name-status', mergeBase, headSha, '--', r.caminho) || '').split('\n').filter(Boolean)) { const s = l[0]; if (s in c) c[s]++; else c.M++; }
  return c;
}).filter((c) => c.A + c.M + c.D > 0);

const casa = (f, lista) => (lista || []).some((p) => f === p || f.startsWith(p));
const ehSpec = (f) => /\.(spec|test)\.[tj]s$/.test(f);
const ehEstilo = (f) => /\.(s?css|sass|less)$/.test(f);
const ehTemplate = (f) => /\.html$/.test(f);
const ehVitrine = (f) => casa(f, CFG.vitrine);
const ehStory = (f) => /\.stories\.[tj]s$|\/stories\//.test(f);
const ehDoc = (f) => /\.(md|mdx)$/.test(f);
const ehCodigo = (f) => CFG.codigoPrincipal && f.startsWith(CFG.codigoPrincipal) && !ehSpec(f) && !ehEstilo(f) && !ehTemplate(f) && !ehStory(f);
const grupos = { 'Código da biblioteca/app': [], 'Templates (HTML)': [], 'Estilos': [], 'Testes (spec)': [], 'Vitrine/galeria/app de teste': [], 'Stories': [], 'Docs': [], 'Config e outros': [] };
for (const f of arquivos) {
  const g = ehSpec(f) ? 'Testes (spec)' : ehVitrine(f) ? 'Vitrine/galeria/app de teste' : ehStory(f) ? 'Stories' : ehDoc(f) ? 'Docs'
    : ehEstilo(f) ? 'Estilos' : ehTemplate(f) ? 'Templates (HTML)' : ehCodigo(f) ? 'Código da biblioteca/app' : 'Config e outros';
  grupos[g].push(f);
}
const totais = [...num.values()].reduce((t, n) => ({ add: t.add + n.add, del: t.del + n.del }), { add: 0, del: 0 });

// componentes tocados = pasta logo abaixo de codigoPrincipal
const comps = new Map();
if (CFG.codigoPrincipal) for (const f of arquivos) {
  if (!f.startsWith(CFG.codigoPrincipal) || ehSpec(f)) continue;
  const resto = f.slice(CFG.codigoPrincipal.length).split('/');
  if (resto.length > 1) { const c = resto[0] === 'core' && resto.length > 2 ? resto.slice(0, 2).join('/') : resto[0]; comps.set(c, (comps.get(c) || 0) + 1); }
}

// ---------------------------------------------------------------- sinais extraídos do diff (mudanças de contrato)
const diffU0 = arquivos.length ? git('diff', '-U0', '-M', mergeBase, headSha, '--', ...arquivos) : '';
const mais = [], menos = [];
{ let arq = null;
  for (const l of diffU0.split('\n')) {
    if (l.startsWith('+++ ')) { arq = l.startsWith('+++ b/') ? l.slice(6) : null; continue; }
    if (l.startsWith('--- ') || !arq) continue;
    if (l.startsWith('+')) mais.push({ arq, t: l.slice(1) }); else if (l.startsWith('-')) menos.push({ arq, t: l.slice(1) });
  } }
const naoSpec = (x) => !ehSpec(x.arq);
const RE_IN = /\b(?:readonly\s+)?(\w+)\s*=\s*(?:input|model)(?:\.required)?(?:<[^>]*>)?\s*\(|@Input\([^)]*\)\s*(?:set\s+)?(\w+)/g;
const RE_OUT = /\b(?:readonly\s+)?(\w+)\s*=\s*output(?:<[^>]*>)?\s*\(|@Output\([^)]*\)\s*(\w+)/g;
const nomes = (lista, re) => [...new Set(lista.filter(naoSpec).flatMap((x) => [...x.t.matchAll(re)].map((m) => ((m[1] || m[2]) ? `${m[1] || m[2]} (${path.basename(x.arq)})` : null))).filter(Boolean))];
const inAdd = nomes(mais, RE_IN), inDel = nomes(menos, RE_IN);
const outAdd = nomes(mais, RE_OUT), outDel = nomes(menos, RE_OUT);
const novosInputs = inAdd.filter((x) => !inDel.includes(x)), removidosInputs = inDel.filter((x) => !inAdd.includes(x));
const novosOutputs = outAdd.filter((x) => !outDel.includes(x)), removidosOutputs = outDel.filter((x) => !outAdd.includes(x));
const tokensNovos = [...new Set(mais.filter((x) => ehEstilo(x.arq)).map((x) => /(--[\w-]+)\s*:/.exec(x.t)?.[1]).filter(Boolean))];
const apiPublica = CFG.apiPublica && status.has(CFG.apiPublica)
  ? { add: mais.filter((x) => x.arq === CFG.apiPublica).map((x) => x.t.trim()), del: menos.filter((x) => x.arq === CFG.apiPublica).map((x) => x.t.trim()) } : null;
const specAdd = mais.filter((x) => ehSpec(x.arq) && /^\s*(it|test)(\.each)?\s*\(/.test(x.t)).length;
const specDel = menos.filter((x) => ehSpec(x.arq) && /^\s*(it|test)(\.each)?\s*\(/.test(x.t)).length;
const depsMudaram = status.has('package.json') ? mais.filter((x) => x.arq === 'package.json' && /"[^"]+":\s*"[~^]?\d/.test(x.t)).map((x) => x.t.trim()) : [];

// ---------------------------------------------------------------- commits (só como pista; mensagens costumam ser informais)
const commits = git('log', '--no-merges', '--format=%h %s', `${mergeBase}..${headSha}`).split('\n').filter(Boolean);
const merges = Number(git('rev-list', '--count', '--merges', `${mergeBase}..${headSha}`));
const autores = [...new Set(git('log', '--no-merges', '--format=%an', `${mergeBase}..${headSha}`).split('\n').filter(Boolean))];

// ---------------------------------------------------------------- diff compacto com orçamento
const est = (s) => Math.ceil(s.length / 3.5);
const diffCompleto = arquivos.length ? git('diff', '-U3', '-M', mergeBase, headSha, '--', ...arquivos.filter((f) => !ehSpec(f))) : '';
let diffTexto = diffCompleto, diffNota = '';
if (est(diffCompleto) > D.maxTokensDiff) {
  // Orçamento estourado: prioriza código/template/estilo; vitrine e stories entram como resumo de linhas.
  const prior = arquivos.filter((f) => !ehSpec(f) && !ehVitrine(f) && !ehStory(f) && !ehDoc(f));
  diffTexto = prior.length ? git('diff', '-U1', '-M', mergeBase, headSha, '--', ...prior) : '';
  diffNota = `> Diff reduzido (-U1) e sem vitrine/stories/docs/specs: o diff completo passava de ~${D.maxTokensDiff} tokens. Use os números por arquivo acima para esses.`;
  if (est(diffTexto) > D.maxTokensDiff) { diffTexto = diffTexto.slice(0, D.maxTokensDiff * 3); diffNota += '\n> Diff truncado no limite; descreva o restante a partir da lista de arquivos e dos sinais.'; }
}

// ---------------------------------------------------------------- insumos extras
const nomeSeguro = branch.replace(/[\\/]/g, '__');
const dir = path.join(root, '.ai', 'descriptions');
const cacheDir = path.join(dir, '.cache', nomeSeguro);
fs.mkdirSync(cacheDir, { recursive: true });
const anterior = path.join(dir, `${nomeSeguro}.md`);
const revisao = path.join(root, '.ai', 'responses', `${nomeSeguro}.md`);
const templates = ['.github/pull_request_template.md', '.github/PULL_REQUEST_TEMPLATE.md', 'pull_request_template.md', 'docs/pull_request_template.md']
  .find((f) => fs.existsSync(path.join(root, f)));
const sugestaoTicket = (/([A-Z][A-Z0-9]+-\d+)/.exec(branch) || [])[1] || null;
const baseEhTask = RE_TASK.test(base);
const lista = (a) => (a.length ? a.map((x) => `- ${x}`).join('\n') : '- (nenhum)');

const md = `# Contexto para descrição de PR — ${branch}

## Identificação
- branch: \`${branch}\`  ·  ticket: ${sugestaoTicket || '(não encontrado no nome da branch)'}
- base da PR: \`${base}\` (${origemBase})  ·  merge_base: \`${mergeBase.slice(0, 7)}\`  ·  head: \`${headSha.slice(0, 7)}\`
- PR empilhada: ${baseEhTask ? `**sim** — a base é outra task (\`${base}\`); a descrição deve avisar que depende dela` : 'não'}
- escopo: tudo que a branch fez desde a base (${commits.length} ${commits.length === 1 ? 'commit' : 'commits'} sem merge, ${merges} merges, autor(es): ${autores.join(', ') || '—'})
- tamanho: ${arquivos.length} arquivos, +${totais.add} / -${totais.del}${contagens.length ? ' (fora da contagem: ' + contagens.map((c) => `${c.nome}: ${c.A} novos, ${c.M} alterados, ${c.D} removidos`).join('; ') + ')' : ''}
- revisão anterior (pr-review): ${fs.existsSync(revisao) ? `existe em \`.ai/responses/${nomeSeguro}.md\` (use para "Pontos de atenção")` : 'não existe'}
- descrição anterior: ${fs.existsSync(anterior) ? `existe em \`.ai/descriptions/${nomeSeguro}.md\` (atualize mantendo o que ainda vale)` : 'não existe (primeira vez)'}
- template do repositório: ${templates ? `\`${templates}\` (siga-o)` : 'nenhum (use o template da skill)'}
${avisos.length ? '\n## Avisos\n' + avisos.map((a) => `- ${a}`).join('\n') : ''}

## Arquivos por tipo (+adições/-remoções)
${Object.entries(grupos).filter(([, v]) => v.length).map(([g, v]) =>
  `### ${g} (${v.length})\n${v.map((f) => `- ${status.get(f)} \`${f}\` +${num.get(f)?.add ?? 0}/-${num.get(f)?.del ?? 0}`).join('\n')}`).join('\n\n')}

## Componentes/pastas tocados
${comps.size ? [...comps].sort((a, b) => b[1] - a[1]).map(([c, n]) => `- ${c} (${n} arquivos)`).join('\n') : '- (nenhum em ' + (CFG.codigoPrincipal || 'codigoPrincipal') + ')'}

## Sinais de mudança de contrato (extraídos do diff, sem IA)
**Inputs novos:**\n${lista(novosInputs)}
**Inputs removidos:**\n${lista(removidosInputs)}
**Outputs novos:**\n${lista(novosOutputs)}
**Outputs removidos:**\n${lista(removidosOutputs)}
**Variáveis CSS (tokens) novas em estilos:** ${tokensNovos.length ? tokensNovos.slice(0, 40).join(', ') : '(nenhuma)'}
**API pública (${CFG.apiPublica || 'n/a'}):** ${apiPublica ? `+${apiPublica.add.length} / -${apiPublica.del.length}\n${[...apiPublica.add.map((x) => `+ ${x}`), ...apiPublica.del.map((x) => `- ${x}`)].join('\n')}` : 'sem alteração'}
**Dependências (package.json):** ${depsMudaram.length ? depsMudaram.join(' | ') : 'sem alteração'}
**Testes automatizados:** ${grupos['Testes (spec)'].length ? `${grupos['Testes (spec)'].length} arquivo(s) de spec alterados; ~${specAdd} casos (it/test) adicionados, ~${specDel} removidos` : '**nenhum spec alterado**'}
${(CFG.vitrine || []).length ? `**Vitrine/galeria:** ${grupos['Vitrine/galeria/app de teste'].length ? 'alterada (' + grupos['Vitrine/galeria/app de teste'].length + ' arquivos)' : 'não alterada'}` : ''}
**Comando de testes do projeto:** ${CFG.testes ? '`' + CFG.testes.replace('{alvo}', [...comps.keys()][0] || '<alvo>') + '`' : '(não configurado)'}

## Commits (pista; mensagens costumam ser informais, NÃO descreva a PR a partir delas)
${commits.slice(0, 60).map((c) => `- ${c}`).join('\n')}${commits.length > 60 ? `\n- … e mais ${commits.length - 60}` : ''}

## Diff do trabalho inteiro da branch (merge_base..head)
${diffNota}
\`\`\`diff
${diffTexto}
\`\`\`
`;
fs.writeFileSync(path.join(cacheDir, 'contexto.md'), md);
fs.writeFileSync(path.join(cacheDir, 'meta.json'), JSON.stringify({ branch, base, mergeBase, headSha, ticket: sugestaoTicket, empilhada: baseEhTask }, null, 2));

console.log(`pr-description: ${branch} → base ${base} (${origemBase})`);
console.log(`  ${arquivos.length} arquivos, +${totais.add}/-${totais.del}, ~${est(md)} tokens de contexto`);
if (avisos.length) avisos.forEach((a) => console.log(`  ⚠ ${a}`));
console.log(`  contexto: ${path.relative(root, path.join(cacheDir, 'contexto.md'))}`);
console.log(`  gravar a descrição em: ${path.relative(root, anterior)}`);
