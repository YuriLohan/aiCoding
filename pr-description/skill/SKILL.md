---
name: pr-description
description: Escreve a descrição de uma Pull Request (título + corpo) cobrindo TUDO que a branch fez desde a branch-mãe, não só os últimos commits. Use quando o usuário pedir descrição de PR, "descreve essa PR", "/pr-description" ou quiser atualizar a descrição depois de novos commits.
argument-hint: "[branch] [base=<branch>] [--sem-fetch]"
---

# pr-description

Gera `.ai/descriptions/<branch>.md` com o **título** e o **corpo** prontos para colar na PR.
O trabalho pesado (git, agrupamento, sinais de contrato) é feito por script, sem tokens. A IA só escreve.

## Etapa 1 — Coletar (script, não pule)

Rode na raiz do repositório:

```
node .github/skills/pr-description/scripts/descricao.mjs [branch] [base=<branch>]
```

- Sem argumento, usa a branch atual. A branch-mãe é detectada sozinha (use `base=` se o aviso apontar empate ou erro).
- O script imprime o tamanho do contexto e grava `.ai/descriptions/.cache/<branch>/contexto.md`.
- Se o script falhar, mostre o erro ao usuário e pare. Não tente adivinhar a base nem montar o diff na mão.

## Etapa 2 — Escrever

Leia **apenas** `contexto.md` e o `template.md` desta skill. Se existir `.ai/pr-description.projeto.md`, leia também: ele define idioma, estilo do título e seções do projeto e **vence** o template genérico.
Se existir `.ai/pr-description.exemplo.md` (corpo de uma PR que o autor considera referência), copie a estrutura e o tom dele.
Se o contexto indicar um template de PR do repositório, siga a estrutura dele.

Só abra outros arquivos do repositório para tirar uma dúvida concreta que o diff não resolve (ex.: o que um input significa). Não leia o repositório "para entender melhor".

### Regras de conteúdo

1. **Cubra a branch inteira** (do merge_base até o head). Quem lê a PR não sabe quais commits são novos. Se existir descrição anterior, use-a como base: mantenha o que continua verdadeiro, corrija o que mudou, acrescente o novo. Nunca escreva "agora também…" ou "nesta atualização…".
2. **Descreva comportamento, não commits.** As mensagens de commit costumam ser informais ("fix stuff"); use-as só como pista de intenção. A fonte da verdade é o diff e os sinais extraídos.
3. **Agrupe por tema**, não por arquivo: o que muda para quem usa o componente, depois o que muda por dentro.
4. **Mudanças de contrato sempre aparecem**: inputs/outputs novos ou removidos, API pública, tokens, dependências. Se algo foi removido ou renomeado, diga se é breaking change.
5. **Não invente.** Não afirme que algo foi testado, validado ou "sem impacto" sem evidência no contexto. Quando faltar informação que só o autor tem (motivo da tarefa, link do design, prints, resultado de teste manual), escreva o campo com `⚠️ confirmar:` e uma pergunta curta. Prefira poucas pendências bem escolhidas.
6. **Testes**: informe o que o contexto mostra (specs alterados e quantos casos). Se **nenhum spec** foi alterado, escreva isso com clareza na seção de testes, sem suavizar. Passos de teste manual devem ser deriváveis do que mudou (estados, layouts, teclado, temas); não liste cenários de componentes que a PR não tocou.
7. **PR empilhada**: se a base for outra task, abra o corpo avisando de qual PR/branch ela depende e que o diff mostrado é só o desta task.
8. **Pontos de atenção**: se existir revisão do `pr-review` para a branch, traga os achados Críticos/Importantes que o autor ainda não resolveu como "Problemas conhecidos" (sem copiar o texto da revisão, só o essencial). Sem revisão, inclua apenas limitações que o próprio diff evidencia.
9. **Prints e vídeos**: você não consegue gerá-los. Deixe o espaço marcado em "Antes e depois" com a lista do que vale capturar (uma linha por estado/layout alterado).
10. Tamanho proporcional: PR pequena, descrição curta. Não encha seções vazias; omita a seção que não se aplica.

### Título

Siga o padrão do projeto (ver `.ai/pr-description.projeto.md`). Padrão genérico: `[TICKET] verbo no imperativo + o que muda`, até ~80 caracteres, sem ponto final.

## Etapa 3 — Gravar e responder

1. Grave o resultado em `.ai/descriptions/<branch>.md` no formato do `template.md` (cabeçalho com `head_sha`, `base` e `merge_base` para saber depois se a descrição está defasada).
2. Responda ao usuário em poucas linhas: caminho do arquivo, a base usada, as pendências `⚠️ confirmar` (liste-as) e um aviso se o script emitiu algum.
3. **Não** cole a descrição inteira na resposta do chat. O usuário abre o arquivo.
4. **Não** abra nem edite a PR no GitHub; entregar o texto é o limite desta skill.

## Atualizar depois de novos commits

Rode `/pr-description` de novo. O script sempre recalcula a branch inteira e a IA reescreve a descrição completa a partir da anterior. Compare o `head_sha` do arquivo com o atual para saber se está defasada.
