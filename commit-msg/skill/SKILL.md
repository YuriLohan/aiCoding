---
name: commit-msg
description: Sugere mensagens de commit a partir das mudanças STAGED, no estilo do projeto. Use quando o usuário pedir nome/mensagem de commit, "/commit-msg", ou quiser saber se deve dividir o commit.
argument-hint: "[dica opcional do que foi feito]"
---

# commit-msg

Objetivo: 3 sugestões de mensagem para o commit staged, gastando pouco. O botão ✨ do Source Control já gera uma mensagem sozinho; esta skill serve quando você quer opções, um corpo explicativo ou saber se o commit deve ser dividido.

## Passo 1 — Coletar (script)

```
node .github/skills/commit-msg/scripts/staged.mjs
```

- Se imprimir `NADA STAGED`, diga ao usuário para dar `git add` e pare.
- Use **só** a saída do script (e `.ai/commit-instructions.md`, se existir). Não abra outros arquivos.

## Passo 2 — Sugerir

Siga as regras de `.ai/commit-instructions.md` (estilo do projeto). Sem esse arquivo, imite o estilo de "seus últimos commits" da saída: idioma, caixa, prefixos (`feat:`, `[DSJA-NN]`…), tamanho.

Responda **no chat**, neste formato e nada mais:

```
1. <mensagem mais precisa>
2. <alternativa mais curta>
3. <alternativa com corpo>   ← só se a mudança tiver um "porquê" que vale registrar

<linha em branco>
<corpo da opção 3, 1–3 linhas, se houver>
```

Regras:
- Assunto até ~72 caracteres, imperativo, sem ponto final. Diga **o que muda no comportamento**, não o nome do arquivo ("fix calendar focus on month change", não "update calendar.component.ts").
- Se a dica do usuário (argumento) existir, use-a como intenção, mas confira com o diff.
- Se a saída trouxer alerta de várias áreas, depois das opções sugira em uma linha como dividir (quais arquivos em cada commit) e a mensagem de cada.
- Se houver arquivos modificados não staged, avise em uma linha.
- Não rode `git commit`. O usuário escolhe e commita (pode colar no campo do Source Control).
