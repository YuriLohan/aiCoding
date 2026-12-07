---
name: pr-review
description: Revisa uma branch contra a sua branch-mãe, como revisão de PR, e grava o resultado em .ai/responses/<branch>.md com veredito (Aprovar, Aprovar com ressalvas, Solicitar mudanças). Use quando o usuário pedir revisão de branch, review de PR ou /pr-review.
argument-hint: "[branch] [base=<branch>] [destino=task|feature|release] [--completa] [--funcional]"
---

# Revisão de PR (pré-checagem + triagem + revisão profunda + teste funcional)

Objetivo: revisão precisa gastando o mínimo de tokens. Siga as etapas **na ordem** e **não leia nada além do que cada etapa pede**.

Regras gerais:
- Responda e escreva o arquivo final em **português**.
- **Não altere código** do projeto. As únicas escritas permitidas são `.ai/responses/<branch>.md` e, na Etapa 4, `.ai/e2e/tests/<branch>.spec.ts`.
- Não rode `npm install`, build nem a suíte inteira de testes.
- Revise **apenas o que a branch mudou**. Problema que já existia antes vai para "Fora do escopo", sem afetar o veredito.
- O que é específico deste repositório (pastas, branch principal, regras) está em `.ai/pr-review.config.json`. Você não precisa ler esse arquivo: o `context.md` já traz o que importa.

## Etapa 1: pré-checagem (script, custo zero)

Rode no terminal, na raiz do repositório, repassando os argumentos que o usuário deu (pode ser nenhum):

```
node .github/skills/pr-review/scripts/precheck.mjs <argumentos do usuário>
```

Leia **somente** o arquivo `context.md` indicado na última linha da saída. Ele traz branch, base, merge-base, destino, modo, arquivos com risco (dica), regras do projeto, comando de testes e os achados automáticos.

- Se `modo` for **sem-mudancas**: diga ao usuário que não há commits novos desde a última revisão, sugira `--funcional` (só o teste funcional) ou `--completa` (refazer tudo) e pare.
- Se `modo` for **so-funcional**: o código não mudou desde a última revisão. **Pule as Etapas 2 e 3.** Leia o arquivo de resposta existente (caminho no `context.md`) para pegar o objetivo da branch e os achados Críticos/Importantes, rode a Etapa 4 e depois a 5 e a 6. Na Etapa 6, mantenha todos os achados anteriores, preencha a seção "Teste funcional", acrescente os bugs que o teste encontrar, recalcule o veredito e adicione uma linha em "Histórico" com modo `so-funcional`.
- Se houver **Avisos** (empate de base, commits não enviados, base trocada, diff grande): repita-os ao usuário no final.
- Se a base parecer errada (ex.: uma branch irmã ou filha), pare e peça para o usuário rodar de novo com `base=<branch>`.
- Anote o campo **teste funcional** do `context.md`: ele decide se a Etapa 4 roda.

## Etapa 2: triagem (subagente barato)

Use o subagente **pr-triage** passando o caminho do `context.md`. Ele devolve:
arquivos de risco **alto/médio/baixo** com o motivo, achados da pré-checagem confirmados ou descartados, e pontos de atenção por arquivo.

Se o subagente falhar ou aparecer como indisponível, anote a mensagem de erro exata para o resumo final e faça a triagem você mesmo **lendo só o `context.md`** (sem abrir o diff) e use a coluna "risco (dica)".

## Etapa 3: revisão profunda (você, modelo forte)

Escopo pelo `destino` do `context.md`:

| destino | arquivos revisados a fundo | confiança mínima para entrar na lista |
|---|---|---|
| task | só risco **alto** (se não houver nenhum, pule esta etapa) | 80 |
| feature | risco **alto** e **médio** | 80 |
| release | todos, exceto arquivos de vitrine/demo de risco baixo | 70 |

Para cada arquivo do escopo:
1. Leia o trecho dele em `diff.diff` (ou rode `git diff -U20 <de> <head> -- <arquivo>` se precisar de mais contexto). Abra o arquivo inteiro (`git show <head>:<arquivo>`) **só** quando o diff não bastar para confirmar um problema.
2. Procure os problemas de [checklist.md](./checklist.md) e, se o `context.md` listar `.ai/pr-review.projeto.md`, também os desse checklist do projeto. Comece pelos pontos de atenção da triagem.
3. Para cada achado da pré-checagem marcado como **Verificar** naquele arquivo: confirme lendo ±15 linhas. Ou ele vira achado de verdade (com severidade), ou é descartado.
4. Para convenções, confirme a regra nos arquivos da seção **Regras do projeto** do `context.md`, começando pelo mais geral (`CLAUDE.md`, `AGENTS.md`, `copilot-instructions.md`) e abrindo os específicos só se o geral não cobrir. **Não reporte convenção que nenhuma regra escrita do projeto menciona** (no máximo vira Sugestão).

Se o destino for **feature** ou **release** e algum `.spec.ts` tiver mudado, rode apenas os testes afetados com o **comando de testes** do `context.md` (troque `{alvo}` pelo nome do componente). Registre passou/falhou. Teste falhando = achado **Crítico**.

Categorize cada achado pelo **tipo do problema**, não pela regra citada: falta de teste ou teste quebrado vai em **Testes**, mesmo quando a regra vem de um arquivo de convenções.

### Nota de confiança (0–100) para cada achado
- **90–100**: comprovado no código (você consegue apontar a linha e o cenário que quebra).
- **80–89**: muito provável, depende de um detalhe que você não viu, mas o padrão é claro.
- **50–79**: plausível, não confirmado → vai para "Verificar manualmente".
- **< 50**: descarte.

### Severidade
- 🔴 **Crítico**: bug que quebra comportamento, regressão, teste quebrado ou focado (`.only`), breaking change não intencional na API pública, falha grave de acessibilidade (ex.: componente inutilizável por teclado), risco de segurança (XSS).
- 🟠 **Importante**: violação de convenção escrita do projeto no código principal, lógica nova relevante sem teste, vazamento (timer/listener/subscription sem limpeza), acessibilidade incompleta, valor fixo no lugar de token de design.
- 🟡 **Sugestão**: legibilidade, nomes, duplicação, simplificação, problemas em código de vitrine/demo.

## Etapa 4: teste funcional (subagente, só quando indicado)

Rode só se o campo **teste funcional** do `context.md` começar com **sim**. Se for "opcional", "sem cenário", "desabilitado" ou "não se aplica", pule e registre esse texto na seção "Teste funcional" do resultado.

Pré-requisito: a branch revisada precisa estar em checkout. Se não estiver, registre "não executado: branch não está em checkout" e siga.

Use o subagente **pr-e2e** passando: a branch, o caminho do `context.md` e um resumo de até 10 linhas (objetivo da branch + achados Críticos/Importantes com arquivo:linha). Ele escreve o teste, roda o Playwright contra o app e devolve STATUS, BUGS, A11Y e LIMITAÇÕES.

Como usar o retorno:
- Cada bug confirmado vira achado na categoria certa (Bugs/Lógica ou Acessibilidade), com a confiança que o subagente deu. Bug funcional confirmado por teste = 🔴 **Crítico**. Violação grave de axe em componente alterado = 🟠 **Importante** (🔴 se impede o uso por teclado).
- "não compila" = 🔴 **Crítico**.
- "não executado" (rede, proxy, ambiente) **não** muda o veredito; só registre o motivo.
- Se um achado da Etapa 3 foi confirmado pelo teste, suba a confiança dele para 95–100 e cite o teste. Se o teste mostrou que não acontece, rebaixe para "Verificar manualmente" ou descarte.
- O teste funcional **não substitui** os testes unitários: um Crítico de teste unitário quebrado continua valendo mesmo que o teste funcional passe. Deixe isso explícito na seção "Teste funcional" quando for o caso.

Se o subagente falhar ou aparecer como indisponível, **não pule a etapa**: anote a mensagem de erro exata, leia `.github/agents/pr-e2e.agent.md` e siga você mesmo as instruções dele (escrever o spec, rodar `e2e-run.mjs`, ler só o resumo, devolver no mesmo formato). Registre na seção "Teste funcional" que rodou sem subagente e qual foi o erro. Nunca pilote o navegador passo a passo.

## Etapa 5: veredito (regra fixa)

- Qualquer 🔴 Crítico → **Solicitar mudanças**
- Algum 🟠 Importante e nenhum Crítico → **Aprovar com ressalvas**
- Só 🟡 Sugestões ou nada → **Aprovar**

Itens de "Verificar manualmente" e "Fora do escopo" **não** mudam o veredito.

## Etapa 6: gravar o resultado

Escreva `.ai/responses/<branch>.md` (o caminho exato está no `context.md`) seguindo [template.md](./template.md). O `head_sha` e a `base` do cabeçalho são obrigatórios: é por eles que a próxima execução faz a revisão incremental.

- Modo **completa**: crie ou sobrescreva o arquivo.
- Modo **so-funcional**: edite o arquivo existente como descrito na Etapa 1 (nada além de teste funcional, novos achados dele, veredito e histórico).
- Modo **incremental**: leia o arquivo anterior, marque cada achado antigo como ✅ Resolvido ou ⏳ Pendente (olhando só os arquivos que mudaram), acrescente os novos, recalcule o veredito e adicione uma linha em "Histórico".

No chat, responda só com: veredito, contagem por severidade, os 3 achados mais graves em uma linha cada, o status do teste funcional, os avisos e o caminho do arquivo. Não repita o relatório inteiro.
