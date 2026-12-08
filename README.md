# aiCoding

Ferramentas de IA para o dia a dia de desenvolvimento, para levar de um projeto para outro.

Hoje o repositório tem três ferramentas para o GitHub Copilot no VS Code, pensadas para projetos **Angular**. As três gastam poucos tokens porque fazem a parte mecânica com scripts e só usam IA onde precisa de julgamento:

- **pr-review** (`/pr-review`): revisa a branch contra a branch-mãe e grava um relatório com veredito.
- **pr-description** (`/pr-description`): escreve o título e a descrição da PR cobrindo **tudo** que a branch fez desde a branch-mãe. Veja a [seção 11](#11-pr-description-descrição-de-pr).
- **commit-msg** (botão ✨ do Source Control ou `/commit-msg`): sugere a mensagem de commit das mudanças staged, no estilo do projeto. Veja a [seção 12](#12-commit-msg-mensagens-de-commit).

---

## Sumário

1. [O que a pr-review faz](#1-o-que-a-pr-review-faz)
2. [Como ela funciona por dentro](#2-como-ela-funciona-por-dentro)
3. [Antes de começar](#3-antes-de-começar)
4. [Passo a passo: instalar num projeto](#4-passo-a-passo-instalar-num-projeto)
5. [Passo a passo: fazer uma revisão](#5-passo-a-passo-fazer-uma-revisão)
6. [O arquivo de configuração](#6-o-arquivo-de-configuração)
7. [Presets: projetos já configurados](#7-presets-projetos-já-configurados)
8. [Atualizar a ferramenta](#8-atualizar-a-ferramenta)
9. [Problemas comuns](#9-problemas-comuns)
10. [Estrutura deste repositório](#10-estrutura-deste-repositório)
11. [pr-description: descrição de PR](#11-pr-description-descrição-de-pr)
12. [commit-msg: mensagens de commit](#12-commit-msg-mensagens-de-commit)

---

## 1. O que a pr-review faz

Você está numa branch (por exemplo, a de uma task) e quer saber se ela pode subir. Você digita `/pr-review` no chat do Copilot e recebe um arquivo `.ai/responses/<branch>.md` com:

- a branch revisada e a branch-mãe usada na comparação;
- o **veredito**: Aprovar, Aprovar com ressalvas ou Solicitar mudanças;
- um resumo do que a branch mexeu;
- os problemas encontrados, cada um com severidade, nota de confiança, `arquivo:linha` e sugestão de correção;
- opcionalmente, o resultado de um **teste funcional** que abre o app no navegador e testa as mudanças.

Ela só **lê** o código. Nunca altera arquivos do projeto, nunca faz commit.

## 2. Como ela funciona por dentro

A revisão passa por quatro etapas. As duas primeiras são baratas de propósito, para a IA cara ler o mínimo possível.

| Etapa | Quem faz | O que faz | Custo |
|---|---|---|---|
| 1. Pré-checagem | script Node | Descobre a branch-mãe, monta o diff sem ruído, procura violações de convenção por regex, mapeia telas afetadas | zero tokens |
| 2. Triagem | IA barata (subagente `pr-triage`) | Classifica cada arquivo em risco alto, médio ou baixo e confirma ou descarta os achados do script | baixo |
| 3. Revisão profunda | IA forte (o modelo do chat) | Lê só os arquivos de risco e procura bugs, acessibilidade, vazamentos, quebra de API e falta de teste | médio |
| 4. Teste funcional (opcional) | IA (subagente `pr-e2e`) + Playwright | Escreve um teste curto, sobe o app, roda no navegador headless e lê só o resumo | baixo |

O **veredito** não é opinião do modelo, segue uma regra fixa:

- qualquer 🔴 Crítico → **Solicitar mudanças**
- algum 🟠 Importante e nenhum Crítico → **Aprovar com ressalvas**
- só 🟡 Sugestões ou nada → **Aprovar**

**Branch-mãe.** O script compara a sua branch com a mais próxima de onde ela saiu, não com a `main`. Em branches empilhadas, isso faz muita diferença: no projeto de origem, revisar uma task contra a mãe certa custou cerca de 17 mil tokens, contra uns 60 mil se fosse contra a release.

**Revisão incremental.** O arquivo de resposta guarda o commit revisado. Na próxima vez, só os commits novos são lidos, e os achados antigos são marcados como ✅ Resolvido ou ⏳ Pendente.

**Rigor por destino.** Quanto mais perto da produção, mais completa a revisão:

| Destino do PR | O que roda |
|---|---|
| task → `feature/*` | pré-checagem, triagem, revisão profunda só nos arquivos de risco alto |
| `feature/*` → `release/*` (ou PR comum → principal) | tudo, nos arquivos de risco alto e médio, com teste funcional |
| `release/*` → principal | tudo, em todos os arquivos, com teste funcional |

## 3. Antes de começar

Você precisa de:

- **VS Code** com **GitHub Copilot** (chat em modo **Agent**).
- **Node.js 18 ou mais novo** (`node --version`).
- **Git**.
- O projeto clonado e com `npm install` feito (o teste funcional usa o Angular CLI do projeto).
- Para o teste funcional: internet liberada para o npm na primeira vez. O script baixa o Playwright, o axe e o Chromium (cerca de 150 MB) numa pasta própria, sem mexer no `package.json` do projeto.

## 4. Passo a passo: instalar num projeto

### 4.1. Baixe este repositório (uma vez por máquina)

Escolha uma pasta fora dos seus projetos, por exemplo `Documents`:

```powershell
cd ~\Documents
git clone https://github.com/<seu-usuario>/aiCoding.git
```

Você só faz isso uma vez. Esta cópia serve para instalar em quantos projetos quiser.

### 4.2. Entre no projeto que vai receber a skill

```powershell
cd ~\Documents\<pasta-do-projeto>
```

Tem que ser a **raiz** do repositório (a pasta que tem o `.git` e o `angular.json`).

### 4.3. Rode o instalador

Num projeto novo, deixe o instalador detectar tudo sozinho:

```powershell
node ..\aiCoding\instalar.mjs
```

Ajuste o caminho `..\aiCoding` se você clonou em outro lugar. Se o projeto já tiver um preset (veja a [seção 7](#7-presets-projetos-já-configurados)), use:

```powershell
node ..\aiCoding\instalar.mjs --preset=ion
```

O instalador instala **todas as skills** por padrão. Para escolher, use `--skills=` com uma lista, por exemplo `--skills=pr-description,commit-msg`. (O comando antigo `pr-review\instalar.mjs` continua funcionando e instala só a pr-review.)

O instalador:

1. copia a skill para `.github/skills/pr-review/` e os dois agentes para `.github/agents/`;
2. cria `.ai/pr-review.config.json` com o que detectou (ou com o preset) e mostra um resumo;
3. coloca tudo isso em `.git/info/exclude`, um "gitignore" que vale **só para a sua máquina**. Nada aparece no `git status` e o `.gitignore` do time não é alterado.

### 4.4. Confira a configuração

Abra `.ai/pr-review.config.json` e confira principalmente três campos:

- `branchPrincipal`: a branch de produção (`main`, `master`...).
- `codigoPrincipal`: a pasta do código que importa (`src/app/` num app, `projects/<lib>/src/lib/` numa biblioteca).
- `e2e`: qual projeto do `angular.json` sobe para o teste funcional.

A [seção 6](#6-o-arquivo-de-configuração) explica cada campo.

### 4.5. Recarregue o VS Code

`Ctrl+Shift+P` → **Developer: Reload Window**. Assim o Copilot enxerga a skill nova.

### 4.6. (Opcional) Checklist específico do projeto

Se o projeto tem regras que não estão escritas em nenhum arquivo de convenções, crie `.ai/pr-review.projeto.md` com uma lista curta. A revisão profunda lê esse arquivo junto com o checklist geral. Veja `pr-review/presets/ion.projeto.md` como exemplo.

## 5. Passo a passo: fazer uma revisão

1. Faça checkout da branch que você quer revisar: `git checkout DSJA-75`.
2. No chat do Copilot, em modo **Agent**, digite:

   ```
   /pr-review
   ```

3. Espere terminar. No chat aparece um resumo curto: veredito, contagem por severidade e os 3 problemas mais graves.
4. Abra `.ai/responses/<branch>.md` para ver o relatório completo.

Variações:

| Comando | Para quê |
|---|---|
| `/pr-review` | Revisa a branch atual contra a mãe detectada |
| `/pr-review DSJA-75` | Revisa outra branch sem precisar dar checkout (sem teste funcional) |
| `/pr-review base=DSJA-74` | Força a branch-mãe, quando a detecção errar |
| `/pr-review --funcional` | Inclui o teste funcional (já automático para feature e release) |
| `/pr-review --completa` | Ignora a revisão anterior e refaz tudo |
| `/pr-review destino=release` | Força o nível de rigor |

**Depois que o autor corrigir:** é só rodar `/pr-review` de novo. Se não houver commit novo, ele avisa. Use `--funcional` para rodar só o teste funcional sobre a revisão que já existe.

## 6. O arquivo de configuração

`.ai/pr-review.config.json` é o **único** arquivo que muda de um projeto para outro. Tudo que não estiver nele é detectado na hora.

| Campo | O que é | Exemplo |
|---|---|---|
| `branchPrincipal` | Branch de produção | `"main"` |
| `hierarquia.padraoTask` | Regex do nome das branches de task | `"^[A-Z][A-Z0-9]+-\\d+$"` (DSJA-75, ABC-12) |
| `hierarquia.paisPermitidos` | De quais branches cada tipo pode sair | `{ "feature/": ["release/", "{principal}"] }` |
| `codigoPrincipal` | Pasta do código revisado com mais rigor | `"src/app/"` |
| `apiPublica` | Arquivo de exports de uma biblioteca (ou `null` num app) | `"projects/lib/src/public-api.ts"` |
| `estilosTokens` | Pasta dos tokens de tema (lá cor fixa é permitida) | `"src/styles/"` |
| `altoRisco` | Arquivos ou pastas sempre tratados como risco alto | `["package.json", "src/app/core/"]` |
| `vitrine` | Código de demo/galeria: problemas lá viram só Sugestão | `["projects/demo-app/"]` |
| `excluir` | Pastas que não entram no diff | `["src/assets/i18n/**"]` |
| `resumirComoContagem` | Pastas de dados gerados: entram só como contagem | `[{ "caminho": "src/icons", "nome": "ícones" }]` |
| `regrasDesativadas` | IDs de regras do script que não valem no projeto | `["R09"]` |
| `regrasDoProjeto` | Arquivos de convenções que a IA deve respeitar | `["CLAUDE.md", ".github/copilot-instructions.md"]` |
| `testes` | Comando para rodar só os testes afetados (`{alvo}` = componente) | `"npx jest --silent --testPathPatterns={alvo}"` |
| `e2e.habilitado` | Liga ou desliga o teste funcional | `true` |
| `e2e.angularProjeto` | Projeto do `angular.json` que sobe com `ng serve` | `"demo-app"` |
| `e2e.comando` | Alternativa: comando livre para subir o app (`{porta}` é trocado) | `"npm run start -- --port {porta}"` |
| `e2e.porta` | Porta do app local | `4200` |
| `e2e.galeria` | Pasta das telas de galeria (design systems); `null` em apps | `"projects/demo-app/src/"` |

**Regras automáticas do script** (podem ser desligadas em `regrasDesativadas`). O instalador já desliga as que a versão do Angular do projeto não suporta.

| ID | O que procura |
|---|---|
| R01 | `@Input`/`@Output` (prefira `input()`/`output()`) |
| R02 | `@HostBinding`/`@HostListener` (prefira `host: {}`) |
| R03 | `standalone: true` (padrão desde o Angular 19) |
| R04 | `*ngIf`/`*ngFor`/`*ngSwitch` (prefira `@if`/`@for`/`@switch`) |
| R05 | `ngClass`/`ngStyle` |
| R06 | `.mutate()` em signal |
| R07 | `any` |
| R08 | `console.log` esquecido |
| R09 | injeção pelo construtor (prefira `inject()`) |
| R10 | cor fixa em SCSS fora da pasta de tokens |
| R11 / R12 | arrow function / `new Date()` no template |
| R13 | `debugger` |
| R14 / R15 | teste focado (`.only`, `fit`) / desativado (`.skip`, `xit`) |
| R16–R19 | timers, `subscribe`, `document`/`window` direto, `innerHTML` (para conferir) |
| R20 | `TODO`/`FIXME` novo |
| S01–S05 | lógica sem spec, export faltando na API pública, componente novo sem OnPush, export removido, dependências alteradas |

## 7. Presets: projetos já configurados

Um preset é uma config pronta de um projeto conhecido, em `pr-review/presets/`:

- `<nome>.json`: a config;
- `<nome>.projeto.md` (opcional): o checklist específico.

Hoje existe o preset **`ion`** (design system Angular da Brisanet).

**Criar um preset para um projeto novo:**

1. Instale sem preset e ajuste `.ai/pr-review.config.json` até a revisão ficar boa.
2. Copie o arquivo para `aiCoding/pr-review/presets/<nome>.json` (e o `.ai/pr-review.projeto.md`, se tiver, para `<nome>.projeto.md`).
3. Faça commit no `aiCoding`. Em outra máquina, basta `--preset=<nome>`.

## 8. Atualizar a ferramenta

```powershell
cd ~\Documents\aiCoding
git pull
cd ~\Documents\<pasta-do-projeto>
node ..\aiCoding\instalar.mjs
```

A skill e os agentes são substituídos. A sua config (`.ai/pr-review.config.json`) e as revisões em `.ai/responses/` são mantidas. Para refazer a config, use `--recriar-config`.

## 9. Problemas comuns

**O comando `/pr-review` não aparece no chat.**
Recarregue a janela do VS Code e confira se está em modo **Agent**. Veja se a pasta `.github/skills/pr-review/` existe no projeto.

**"Subagente indisponível" na triagem ou no teste funcional.**
A skill continua sem o subagente: faz a triagem e o teste funcional na conversa principal (custa um pouco mais) e registra o erro no relatório. Causas comuns:
- o modelo pedido no agente não está no seu plano do Copilot, ou é de uma faixa de custo acima do modelo do chat. Troque ou apague o campo `model:` em `.github/agents/pr-triage.agent.md`;
- no modo "Local" do Copilot, a ferramenta **Run Subagent (agent/runSubagent)** precisa estar marcada em **Configure Tools**.

**A branch-mãe detectada está errada.**
Rode com `base=<branch>`. O `context.md` (em `.ai/responses/.cache/<branch>/`) mostra as candidatas que o script considerou.

**"Diff com mais de 100 mil tokens".**
Quase sempre é uma pasta de dados gerados (ícones, traduções). O próprio `context.md` lista as pastas que mais pesam: adicione-as em `resumirComoContagem` ou `excluir`.

**Teste funcional "NÃO EXECUTADO (ambiente)".**
O resumo em `.ai/e2e/resultados/<branch>.md` diz o motivo. Os mais comuns:
- `npm install` bloqueado pela rede ou proxy;
- a branch revisada não está em checkout;
- o spec não existe: o teste ainda não foi escrito pela IA.

Para testar só o executor, sem IA: `node .github\skills\pr-review\scripts\e2e-run.mjs <branch>`.

**O teste funcional passou, mas o veredito continua "Solicitar mudanças".**
Está certo. O teste funcional confere o comportamento no navegador; ele não substitui os testes unitários. Um spec unitário quebrado continua sendo Crítico.

## 10. Estrutura deste repositório

```
aiCoding/
├── README.md                  ← este guia
├── instalar.mjs               ← instala as skills num projeto (rode na raiz do projeto)
├── commit-msg/
│   ├── skill/                 ← vira .github/skills/commit-msg/ (SKILL.md, scripts/staged.mjs)
│   └── instrucoes-padrao.md   ← modelo de .ai/commit-instructions.md
├── pr-description/
│   ├── skill/                 ← vira .github/skills/pr-description/ no projeto
│   │   ├── SKILL.md
│   │   ├── template.md        ← formato do arquivo gerado
│   │   └── scripts/descricao.mjs  ← coleta tudo desde a branch-mãe (sem IA)
│   └── presets/               ← ion.projeto.md (padrão) e ion.exemplo.md (PR de referência)
└── pr-review/
    ├── instalar.mjs           ← atalho: instala só a pr-review
    ├── skill/                 ← vira .github/skills/pr-review/ no projeto
    │   ├── SKILL.md           ← instruções das etapas para o Copilot
    │   ├── checklist.md       ← o que a revisão profunda procura (Angular)
    │   ├── template.md        ← formato do relatório
    │   ├── scripts/
    │   │   ├── config.mjs     ← lê a config e detecta o projeto
    │   │   ├── precheck.mjs   ← etapa 1 (sem IA)
    │   │   └── e2e-run.mjs    ← executor do teste funcional (sem IA)
    │   └── e2e/helpers.ts     ← funções prontas para os testes Playwright
    ├── agentes/               ← viram .github/agents/ no projeto
    │   ├── pr-triage.agent.md
    │   └── pr-e2e.agent.md
    └── presets/
        ├── ion.json
        └── ion.projeto.md
```

**No projeto, depois de instalado** (tudo fora do git):

```
<projeto>/
├── .github/skills/pr-review/    ← a skill de revisão
├── .github/skills/pr-description/ ← a skill de descrição
├── .github/agents/pr-*.agent.md ← os subagentes
└── .ai/
    ├── pr-review.config.json    ← config do projeto
    ├── pr-review.projeto.md     ← checklist do projeto (opcional)
    ├── pr-description.projeto.md ← padrão de descrição do projeto (opcional)
    ├── descriptions/<branch>.md ← as descrições de PR geradas
    ├── responses/<branch>.md    ← os relatórios de revisão
    └── e2e/                     ← Playwright, specs e resultados do teste funcional
```

---

## 11. pr-description: descrição de PR

### O que ela faz

Na branch da task, você digita `/pr-description` no chat do Copilot (modo Agent) e recebe `.ai/descriptions/<branch>.md` com o **título** e o **corpo** da PR, prontos para colar no GitHub.

A diferença para escrever "pelo último commit": a descrição cobre **o trabalho inteiro da branch desde a branch-mãe**. Mesmo que você tenha empilhado 27 commits, merges da base e correções, quem abre a PR vê uma descrição do resultado, não do histórico.

### Como gasta pouco

1. Um script (`descricao.mjs`, sem IA) detecta a branch-mãe, calcula o diff do `merge-base` até o HEAD, agrupa os arquivos por tipo e extrai sinais de contrato: inputs/outputs novos ou removidos, tokens CSS, `public-api.ts`, dependências e quantos casos de teste mudaram.
2. A IA lê só esse contexto (alguns milhares de tokens) e escreve. Não precisa de subagentes nem de modelo caro; o modelo padrão do Copilot basta.
3. O script nunca é incremental: roda sempre a branch inteira, para a descrição nunca ficar com cara de "atualização".

### Comandos

| Comando | O que faz |
|---|---|
| `/pr-description` | Descreve a branch atual |
| `/pr-description DSJA-75` | Descreve outra branch sem dar checkout |
| `/pr-description base=DSJA-74` | Força a branch-mãe, quando a detecção errar |

Depois de novos commits, rode de novo: a descrição é reescrita por inteiro a partir da anterior. O cabeçalho do arquivo guarda o `head_sha`, então dá para ver se está defasada.

### O que ela não faz

- Não inventa. Quando falta algo que só você sabe (motivo da task, link do design, prints, resultado do teste manual), escreve `⚠️ confirmar:` e pergunta. A resposta do chat lista essas pendências.
- Não gera prints nem vídeos; deixa o espaço marcado com o que vale capturar.
- Não abre nem edita a PR no GitHub. Você cola o texto.
- Se a branch não tem nenhum spec alterado, diz isso na seção de testes, sem suavizar.
- Se existir revisão da `pr-review` para a branch, traz os achados importantes ainda abertos como "problemas conhecidos".

### Adaptar ao padrão do projeto

Dois arquivos opcionais em `.ai/` (fora do git):

- `pr-description.projeto.md`: idioma, estilo do título, seções e particularidades do projeto. O preset `ion` já instala um.
- `pr-description.exemplo.md`: o corpo de uma PR sua que você considera a referência. A skill copia a estrutura e o tom.

O preset `ion` já instala os dois, com a PR da DSJA-75 como exemplo (`pr-description/presets/ion.exemplo.md`). Para outro projeto, crie o seu `<preset>.projeto.md` e `<preset>.exemplo.md` em `pr-description/presets/`.

---

## 12. commit-msg: mensagens de commit

### Duas formas de usar

**1. Botão ✨ no Source Control (o caminho do dia a dia, custo zero extra).** O Copilot já gera mensagem de commit pelo ícone de brilho no campo de mensagem. O instalador liga esse botão a um arquivo de regras do projeto, `.ai/commit-instructions.md`, pela configuração `github.copilot.chat.commitMessageGeneration.instructions`. Dê `git add` (ou o `+` nos arquivos), clique no ✨, revise e commite.

**2. `/commit-msg` no chat (quando quer opções).** Um script resume só o que está staged (arquivos, tamanho, diff com limite de ~6k tokens e seus últimos commits como exemplo de estilo). A IA devolve 3 opções, avisa se há arquivos modificados fora do stage e, se o commit mistura várias áreas, sugere como dividir. Ela não commita: você escolhe e cola.

### O estilo

Na instalação, o script lê os últimos ~150 commits e escreve `.ai/commit-instructions.md` com o estilo encontrado: idioma, se usa Conventional Commits ou não, se usa `[TICKET]`, caixa, verbos mais comuns e exemplos reais. No Ion, por exemplo, ele detecta inglês, minúsculo, sem prefixo de tipo, começando por `fix`/`add`/`remove`/`update`. Edite o arquivo à vontade; ele não é sobrescrito numa reinstalação (só com `--recriar-config`).

### settings.json

- Se o projeto não tem `.vscode/settings.json`, o instalador cria um só com essa configuração e o coloca no `.git/info/exclude`.
- Se já existe e não é versionado, ele adiciona a chave.
- Se é versionado pelo time (ou tem comentários), ele não mexe e imprime o trecho para você colar nas suas Settings (JSON).

Se o botão ✨ parecer ignorar as regras, recarregue a janela. Há relatos de o VS Code às vezes não aplicar as instruções; nesse caso use `/commit-msg`.
