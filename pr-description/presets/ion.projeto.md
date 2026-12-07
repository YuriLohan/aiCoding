# Padrão de descrição de PR — Brisanet Ion

> Origem: PR de referência do autor (DSJA-75), guardada em `.ai/pr-description.exemplo.md`.
> A estrutura abaixo foi extraída dela. Em caso de dúvida, o exemplo vence.

## Idioma e tom
- Corpo em **português (pt-BR)**, denso e técnico, verbos no particípio ("Adicionados…", "Implementada…", "Ajustado…"). Nomes de código, inputs, signals, métodos, tokens e seletores sempre em `crases`.
- Título em **inglês, minúsculo, verbo no imperativo**, com o ticket: `[DSJA-75] add acessibility & states to TextField Range component`.

## Estrutura (nesta ordem, com os emojis; omita a seção que não se aplica)
1. `## 🎯 Context & Objetivo`: 1–3 frases do que a task resolve e para quem, seguidas de `**Task:** DSJA-NN`. Se for PR empilhada, diga de qual task depende.
2. `## 🛠️ O Que Foi Feito`: subgrupos em negrito, só os que existirem na PR: `**Navegação & Lógica:**`, `**Acessibilidade:**`, `**Interface / Estilos:**` (use outros nomes se o tema pedir, ex.: `**API & Inputs:**`). Cada item descreve o efeito citando os símbolos exatos (inputs, signals, métodos, mixins, arquivos de tema). A galeria do `ion-test-app` entra no fim de "Interface / Estilos".
3. `## 🖥️ Impacto Visual (Antes vs Depois)`: tabela `Antes | Depois` com uma linha descrevendo o comportamento antes e depois. Deixe o comentário `<!-- prints/vídeos do autor: ... -->` listando o que capturar.
4. `## 🧪 Roteiro de Testes e Validação`:
   - `### Pré-requisitos` com `**Ambiente / Massa de Teste:**` (como subir o `ion-test-app`, seção da galeria, temas a validar).
   - `### 1. Validação Visual, UI & Acessibilidade`: passos manuais verificáveis, citando exemplos da galeria e props usadas.
   - `### 2. Validação Lógica & Casos de Borda (Edge Cases)`: itens com título em negrito (`**Precedência…:**`) e o que conferir.
   - `### 3. Testes Automatizados`: se não houve spec novo, diga "Não foram adicionados testes automatizados nesta alteração." e traga o comando `npm test -- --runInBand --runTestsByPath <specs relacionados>`; se houve, diga o que cobrem.
5. `## ⚠️ Riscos & Notas de Deploy`: três itens: `**Breaking Changes:**` (Sim/Não, com justificativa: inputs novos com padrão retrocompatível), `**Feature Flag / Dependências:**` (N/A ou o que usa, ex.: `@angular/cdk/a11y`) e `**Observações:**` (problemas conhecidos com causa técnica e o que falta para resolver).

## Específico do Ion
- Temas validados: `default`, `light-v2`, `orange-light-v2` (ajuste se a PR tocar outros).
- Tokens de design novos e mudanças em `public-api.ts` sempre aparecem em "O Que Foi Feito".
- Specs a citar no comando de teste: os `*.spec.ts` dos componentes tocados (pasta `projects/ion/src/lib/...`).
- Revisores são marcados pelo autor na PR; a skill não os escolhe.
