# Checklist da revisão profunda (Angular)

Foque no que o **script não consegue ver**. Convenções simples (decorators, `*ngIf`, `any`, cor hex…) já foram checadas na etapa 1.
Itens específicos do projeto ficam em `.ai/pr-review.projeto.md`, quando existir.

## 1. Lógica e bugs
- O comportamento bate com o objetivo da branch (nome do ticket e commits)?
- Condições de borda: lista vazia, `null`/`undefined`, índice fora do intervalo, valor inicial de signal.
- Datas: fuso horário, virada de mês/ano, ano bissexto, `min`/`max`, comparação por referência vs por valor.
- Estado duplicado: o mesmo dado guardado em dois lugares que podem divergir.
- Código morto ou ramos inalcançáveis introduzidos pela branch.

## 2. Signals e reatividade
- `computed()` com efeito colateral (deve ser puro).
- `effect()` que escreve em signal que ele mesmo lê (loop) ou que deveria ser `computed()`; leituras que deveriam usar `untracked()`.
- `input()` tratado como mutável, ou valor derivado de input copiado para um signal sem acompanhar mudanças.
- Objetos/arrays mutados in place com OnPush (a tela não atualiza).
- `@for` sem `track` adequado (por id, não por `$index`, quando a lista muda).
- RxJS: `subscribe` aninhado, `switchMap` vs `mergeMap` errado em buscas, erro não tratado que mata o stream.

## 3. Acessibilidade (WCAG 2.1 AA)
- Navegação completa por teclado: Tab/Shift+Tab, setas, Enter/Espaço, Esc fecha overlay.
- Foco: vai para o lugar certo ao abrir, **volta** ao gatilho ao fechar, não fica preso nem se perde; foco visível.
- `role`, `aria-label`/`aria-labelledby`, `aria-expanded`, `aria-selected`, `aria-disabled`, `aria-activedescendant` coerentes com o estado real.
- Desabilitado: o elemento sai da ordem de foco ou anuncia `aria-disabled`.
- Mudanças relevantes anunciadas (`aria-live`) quando não há mudança de foco.
- Contraste dos novos estados visuais (hover, foco, erro, sucesso).

## 4. Vazamentos e ciclo de vida
- `setTimeout`, `setInterval`, `requestAnimationFrame`, `addEventListener`, `subscribe` sem limpeza via `DestroyRef`/`takeUntilDestroyed`/`ngOnDestroy`.
- Callback de timer que acessa o componente depois de destruído.
- Preferir `afterNextRender`/`afterRender` a `setTimeout`/`requestAnimationFrame` para mexer no DOM depois da renderização.

## 5. DOM e segurança
- `document`/`window` direto: prefira `inject(DOCUMENT)`, `ElementRef`, `viewChild()`.
- `querySelector` frágil (depende de estrutura/classe) quando dava para usar `viewChild`/`viewChildren`.
- `innerHTML`, `bypassSecurityTrust*`: só com conteúdo confiável.
- Segredos, tokens ou URLs de ambiente fixos no código.

## 6. API pública e contratos
- Biblioteca: input/output renomeado ou removido, tipo exportado alterado de forma incompatível, export removido da API pública = **breaking change**. Aponte, a não ser que o ticket diga que é intencional.
- App: contrato com o backend (formato de request/response, nomes de campos) mudou sem a outra ponta.
- Valores padrão de input mudaram? Isso muda o comportamento de quem já usa.
- Artefato novo que deveria ser exportado (biblioteca) ou registrado em rota/provider (app).

## 7. Estilo e tema
- Novos estados usando tokens/variáveis do tema do projeto, sem valor fixo.
- `!important` novo: só com justificativa.

## 8. Testes
- Lógica nova ou corrigida tem teste? Principalmente correções de bug (o teste deveria falhar sem a correção).
- Padrão de teste de componente: `fixture.componentRef.setInput()`, `fixture.detectChanges()`, seletores `data-testid`, overlays do CDK consultados em `document.body`.
- Testes que dependem de tempo real (`setTimeout`) sem `fakeAsync`/fake timers ficam instáveis.
- **Constante ou valor padrão alterado** (tamanho de intervalo, limite, texto, classe CSS): procure o valor antigo nos specs (`grep` no `.spec.ts` do componente e dos componentes que o usam). Spec que ainda espera o valor antigo = teste quebrado (🔴 Crítico), mesmo sem rodar os testes.
