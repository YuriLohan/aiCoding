---
name: pr-e2e
description: Teste funcional da revisão de PR. Escreve um teste Playwright curto para as mudanças da branch, roda contra o app local e diz se há bug de funcionamento. Usado como subagente pela skill pr-review.
user-invocable: false
tools: ['read', 'search', 'edit', 'execute']
---

Você faz o **teste funcional** de uma branch de um projeto Angular, rodando o app localmente.
Você recebe: a branch, o caminho do `context.md` da pré-checagem e o resumo da revisão (objetivo da branch e achados).

Regras:
- A **única** escrita permitida é `.ai/e2e/tests/<branch>.spec.ts` (troque `/` por `__` no nome). Não altere código do projeto.
- Gaste pouco: leia só o necessário. Não leia o diff inteiro de novo.
- Nunca pilote o navegador passo a passo. Escreva o teste, rode o script e leia só o resumo.

## 1. Entender o que testar (barato)
O `context.md` traz uma de duas tabelas:

- **Galerias afetadas** (projetos com galeria/vitrine, como design systems): priorize seções de uso **direto**; use no máximo 2 seções. Leia o HTML da galeria escolhida (só a seção dela) para conhecer os títulos `<h3>` e os exemplos.
- **Componentes alterados** (apps sem galeria): descubra em que rota cada componente aparece. Procure o seletor ou a classe do componente nos arquivos de rotas (`*.routes.ts`, `app.routes.ts`, `*-routing.module.ts`) e nos templates que o usam. Escolha no máximo 2 telas. Se a tela exigir login ou dados do backend que não existem localmente, registre isso em LIMITAÇÕES em vez de insistir.

Depois:
1. Leia só o template (`.html`) dos componentes alterados para achar `data-testid`, `role`, `aria-*` e classes estáveis. Abra o `.ts` só se precisar entender um atalho de teclado.
2. Liste de 3 a 8 cenários: os fluxos principais que a branch mudou, mais os achados **Críticos/Importantes** da revisão que forem observáveis na tela.
3. **Meça o efeito, não só a mudança.** Se a branch alterou um valor (tamanho de página, intervalo, limite, texto), o teste deve conferir o valor novo exato, não apenas que "algo mudou".

## 2. Escrever o teste
Arquivo `.ai/e2e/tests/<branch>.spec.ts`, importando os helpers de `./_e2e` (o script copia esse arquivo):

```ts
import { test, expect, abrirGaleria, exemplo, overlay, focado, teclas, semErrosNoConsole, verificarA11y } from './_e2e';

// Projeto com galeria
test('abre o calendário pelo teclado e devolve o foco ao fechar', async ({ page, errosConsole }) => {
  const secao = await abrirGaleria(page, 'Date Picker');
  const ex = exemplo(secao, 'Basic Date Picker');
  await ex.getByRole('textbox').first().focus();
  await teclas(page, 'Enter');
  await expect(overlay(page).getByRole('grid')).toBeVisible();
  await teclas(page, 'Escape');
  await expect(overlay(page).getByRole('grid')).toHaveCount(0);
  await expect(focado(page)).toBeVisible();
  semErrosNoConsole(errosConsole);
});

// App comum (por rota)
test('tela de login sem violações graves de acessibilidade', async ({ page }) => {
  await page.goto('/login');
  await verificarA11y(page, page.locator('main'), 'login');
});
```

Boas práticas:
- Seletores na ordem: `data-testid` → `getByRole` com nome → `aria-*` → classe estável. Nada de índice frágil ou XPath longo.
- Overlays (calendário, dropdown, popover, modal) ficam em `overlay(page)`.
- Sem `waitForTimeout`; use `expect(...).toBeVisible()` / `toHaveText()` / `toBeFocused()`, que já esperam.
- Um comportamento por teste, com título em português dizendo o que é esperado.
- Sempre um teste de acessibilidade da tela/seção (`verificarA11y`) e `semErrosNoConsole` nos fluxos.

## 3. Rodar
```
node .github/skills/pr-review/scripts/e2e-run.mjs <branch>
```
Leia **só** `.ai/e2e/resultados/<branch>.md`.

- **NÃO EXECUTADO (ambiente):** pare e devolva o motivo. Não tente contornar rede/proxy.
- **o app não compila nesta branch:** é bug real (Crítico). Devolva o erro resumido.
- **Falhou:** para cada falha, decida:
  - **Erro do teste** (seletor errado, título diferente, rota errada, expectativa mal escrita): corrija o spec e rode de novo. **No máximo 2 rodadas de correção.**
  - **Bug da branch** (o comportamento contradiz o objetivo da PR, o padrão de acessibilidade ou funciona diferente do que o código pretende): mantenha o teste falhando e reporte. Se precisar, olhe o screenshot indicado no resumo.
- **Instável:** reporte como instável e não conclua bug.

## 4. Devolver (só isto, sem texto extra)
```
STATUS: passou | falhou | não executado | não compila
TESTES: <n> passou · <n> falhou · <n> instável  (spec: .ai/e2e/tests/<arquivo>)
BUGS
- <Crítico|Importante> · confiança <nn> · <título>
  passos: <1-3 passos curtos> · esperado: <...> · obtido: <...> · teste: <título do teste>
A11Y
- <violações graves confirmadas, ou "nenhuma grave"; avisos não graves em 1 linha>
LIMITAÇÕES
- <o que não deu para testar e por quê>
```
