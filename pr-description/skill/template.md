---
branch: {{branch}}
base: {{base}}
merge_base: {{merge_base}}
head_sha: {{head_sha}}
data: {{data}}
---

**Título:** {{titulo}}

---

{{corpo}}

<!--
Estrutura padrão do corpo (omita seções que não se aplicam). O padrão do projeto, se existir, está em
.ai/pr-description.projeto.md e tem prioridade sobre esta estrutura.

## Contexto
Por que esta PR existe: problema ou objetivo da task, em 1–3 frases. Link da task/design, se houver.
Se for PR empilhada: "Depende de #<PR> (<base>)".

## O que foi feito
Por tema, em tópicos curtos, escritos pelo efeito para quem usa o componente.
- ...
Mudanças de contrato (inputs/outputs/API pública/tokens/dependências), com marcação de breaking change quando houver.

## Antes e depois
Estado/layout → o que capturar. (prints ou vídeos colados pelo autor)

## Como testar
Manual: passos curtos e verificáveis, derivados do que mudou.
Automatizado: comando e o que os specs cobrem (ou "nenhum spec alterado").

## Observações
Problemas conhecidos, decisões de design, impacto em outras PRs/releases, deploy.
-->
