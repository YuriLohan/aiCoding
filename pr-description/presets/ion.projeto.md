# Padrão de descrição de PR — Brisanet Ion

> Origem: padrão inferido de 3 PRs abertas do autor (#1445, #1452, #1454), lidas só em resumo.
> Para fechar o padrão exato, cole o corpo de uma PR sua que você considera "a referência" em
> `.ai/pr-description.exemplo.md`: a skill passa a copiar a estrutura e o tom dele.

## Idioma e tom
- Corpo em **português (pt-BR)**, direto, no presente ("adiciona…", "corrige…"). Termos de código e nomes de componentes ficam em inglês/como no código (`ion-date-picker`, `valid`/`invalid`).
- Título em **inglês, minúsculo, verbo no imperativo**, prefixado pelo ticket: `[DSJA-75] add acessibility & states to TextField Range component`. Mantenha o nome do componente como o time o chama na task.

## Seções (nesta ordem, omita as que não se aplicam)
1. **Contexto / objetivo**: o que a task resolve para quem usa o componente (ex.: tornar estados de validação e foco claros para teclado e tecnologias assistivas).
2. **O que foi feito**: tópicos agrupados por tema (layouts, tamanhos, estados, acessibilidade, tokens, galeria). Cite inputs novos e a regra de precedência/fallback quando houver (ex.: `invalid` vence `valid`; `split` cai para `default` sem modo range).
3. **Antes e depois**: prints/vídeos por estado ou layout alterado.
4. **Como testar**: passos manuais (visual por tema, acessibilidade por teclado, casos de borda) **e** o comando de teste automatizado: `npx jest --silent --testPathPatterns=<componente>`.
5. **Observações / deploy**: não-breaking ou breaking; problemas conhecidos (ex.: tooltip renderiza atrás do overlay do calendário).

## Específico do Ion
- A galeria (`projects/ion-test-app/`) faz parte da PR: cite as seções novas/alteradas e quais estados elas exibem.
- Tokens de design novos (`--ion-...`) e mudanças em `public-api.ts` sempre aparecem em "O que foi feito".
- PRs empilhadas são comuns (DSJA-74 → 75 → 76, cada base é a task anterior): diga de qual PR depende e que o diff é só da task.
- Se a PR não adiciona/atualiza specs, diga isso explicitamente em "Como testar".
- Revisores: o autor marca revisores na própria PR; a skill não escolhe revisores.
