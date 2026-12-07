## 🎯 Context & Objetivo

Tornar o estado de validação e o foco do `ion-date-picker` mais claros para quem navega com teclado ou utiliza tecnologias assistivas. A mudança mantém os layouts de intervalo existentes e aplica os estados visuais correspondentes ao campo, calendário e controles.

**Task:** DSJA-75

## 🛠️ O Que Foi Feito

**Navegação & Lógica:**

- Adicionados os inputs `valid` e `invalid` (`boolean | [boolean, boolean]`) em `IonDatepickerComponent` e `IonDatePickerInputComponent`, com signals computados (`singleInvalid`, `singleValid`, `rangeStartInvalid`, `rangeStartValid`, `rangeEndInvalid`, `rangeEndValid`) e precedência de `invalid` sobre `valid`.
- Implementado controle do campo ativo no layout `split` por meio do signal `activeSplitInput` (`'start' | 'end'`), atualizado via `pointerdown` e `focusin`.
- Implementada gestão completa de foco e abertura/fechamento em `IonDatepickerComponent` (`onTriggerClick`, `enterCalendarFromKeyboard` para Enter, ArrowDown e ArrowUp, `closeAndReturnFocus` no Escape e na seleção de data, e `onFocusOut` para fechamento ao perder foco externo), diferenciando foco por ponteiro (`returnFocusWithPointer`) de foco por teclado.
- Ajustado `clearDateValue()` em `IonDatePickerInputComponent` para devolver o foco ao input correspondente (ou ao segundo input no layout `split` quando `activeSplitInput() === 'end'`) após acionar o botão de limpeza pelo teclado.
- Implementada navegação por teclado no `IonDatePickerCalendarComponent` (ArrowLeft, ArrowRight, ArrowUp, ArrowDown com troca automática de mês, Home/End na semana, PageUp/PageDown e Shift+PageUp/Shift+PageDown preservando o dia do mês, além de Shift+Tab e ArrowUp na primeira linha retornando foco ao cabeçalho) e corrigido `isRangeLimit` para usar `dayNumber` (1 e 7) em vez de nomes de dias em português.
- Habilitada navegação por setas (ArrowLeft, ArrowRight, Home, End, ArrowDown) no cabeçalho de intervalo de anos e paginação automática ao atingir as extremidades da grade de anos com sincronização de foco via `ChangeDetectorRef`.
- Implementada navegação direcional (ArrowLeft, ArrowRight, ArrowUp, ArrowDown), paginação (PageUp/PageDown na grade de anos) e fechamento isolado via Escape nos seletores de mês e ano do `IonControlPickerComponent`, além de `ChangeDetectionStrategy.OnPush` nos componentes do picker.

**Acessibilidade:**

- Adicionados `cdkTrapFocus`, `role="dialog"`, `aria-modal="false"`, `aria-label="Seletor de data"` e região `aria-live="polite"` (`calendarAnnouncement`) para anunciar trocas de mês e ano.
- Estruturado o calendário com `role="grid"`, `aria-labelledby` vinculado aos IDs únicos de mês e ano (`monthLabelId` e `yearLabelId`), linhas com `role="row"`, cabeçalhos com `role="columnheader"`, células com `role="gridcell"`, `aria-selected`, `aria-disabled` e roving tabindex.
- Atualizado `Day.getAriaLabel()` para gerar descrições legíveis por extenso conforme o idioma (ex.: DD de mês de YYYY, dia da semana em pt-BR).
- Adicionados `role="button"`, `tabindex="0"`, `aria-controls`, `aria-expanded` e suporte a Enter/Space nos rótulos de mês e ano, `aria-label` nos botões de navegação do `IonControlPickerComponent`, `aria-invalid` nos `ion-input` e `aria-hidden="true"` no separador `.split-separator`.
- Padronizada a resolução de localidade efetiva em `Day` (`getEffectiveLocale()`), garantindo que `lang="default"` formate dia, mês e `getAriaLabel()` inteiramente em pt-BR independentemente da localidade do ambiente.

**Interface / Estilos:**

- Adicionados tokens semânticos de validação (`success-color`, `success-hover-color`, `success-pressed-color`, `success-selected-color`, `error-color`, `error-hover-color`, `error-pressed-color`, `error-selected-color`) aos temas `$default`, `$light-v2` e `$orange-light-v2` em `_date-picker.theme.scss`.
- Criado o mixin `picker-tokens($variant)` (primary, success, error) em `date-picker-input.component.scss`, unificando bordas (2px para valid/invalid), estados hover, `:active`, `.calendar-open` / `:focus-within`, animação `picker-select-glow` (90ms) apenas para pointer-focus, anel duplo `@include focus-double-ring` para `:focus-visible` (incluindo variantes verde e vermelha no layout-split) e bloqueio de interação em `.disabled` (`pointer-events: none`, `user-select: none`, `cursor: not-allowed`).
- Adicionado `:focus-visible` nos botões de dia (`.month-day`) e ajustado estilo de células desabilitadas e limites de intervalo em `date-picker-calendar.component.scss`.
- Adicionados exemplos de **Success Date Picker**, **Error Date Picker** e **Disabled Date Picker** na galeria do `ion-test-app`.

## 🖥️ Impacto Visual (Antes vs Depois)

| Antes | Depois |
| --- | --- |
| O `date-picker-input` não refletia os estados visuais de `valid` e `invalid`, não diferenciava foco por ponteiro vs. teclado nos layouts `default`, `joined` e `split`, e não possuía foco visível nem semântica de grade no calendário. | Os layouts `default`, `joined` e `split` exibem bordas de 2px e anéis de foco semânticos para `valid` e `invalid`, mantêm destaque enquanto o calendário está aberto (`.calendar-open`) e oferecem navegação completa por teclado com indicador `:focus-visible`. |

<!-- prints/vídeos do autor: success, errorDatePicker -->

## 🧪 Roteiro de Testes e Validação

### Pré-requisitos

**Ambiente / Massa de Teste:** Subir a aplicação de testes (`npm start` ou `ng serve ion-test-app`), acessar a seção Date Picker na galeria de componentes e validar nos temas `default`, `light-v2` e `orange-light-v2`.

### 1. Validação Visual, UI & Acessibilidade

- Na galeria do `ion-test-app`, verificar os novos exemplos **Success Date Picker** (`layout="joined"`, `[valid]="true"`), **Error Date Picker** (`layout="split"`, `[invalid]="true"`) e **Disabled Date Picker** (`layout="joined"`, `[disabled]="true"`), conferindo bordas de 2px, cores de hover, `:active` e estado aberto (`.calendar-open`) nos três temas.
- Navegar via Tab até o `date-picker-input` nos layouts `default`, `joined` e `split` e validar o anel duplo de `:focus-visible` (primário, verde para valid e vermelho para invalid no split).
- Pressionar Enter, ArrowDown ou ArrowUp no input para abrir o calendário, verificar o `cdkTrapFocus`, navegar entre dias com as setas, Home/End e PageUp/PageDown, e confirmar via leitor de tela ou inspeção DOM os atributos `role="grid"`, `aria-labelledby`, `aria-selected`, `aria-label` por extenso nos dias e o anúncio `aria-live="polite"` ao trocar mês/ano.
- Navegar até os rótulos de mês e ano no cabeçalho, abrir cada seletor com Enter ou Space, mover entre opções com as setas (e paginar anos com PageUp/PageDown) e pressionar Escape para confirmar que apenas o seletor fecha e o foco retorna ao rótulo correspondente.

### 2. Validação Lógica & Casos de Borda (Edge Cases)

- **Precedência de validação e tuplas no split:** Passar `[valid]="true"` e `[invalid]="true"` simultaneamente e confirmar que o estado invalid prevalece; testar tuplas `[valid]="[true, false]"` e `[invalid]="[false, true]"` no layout `split` verificando independência entre data inicial e final.
- **Modalidade de foco (ponteiro vs. teclado):** Clicar no input ou selecionar uma data com o mouse e verificar que o retorno de foco aciona o brilho de ponteiro (`pointer-focus`) sem exibir o anel duplo de teclado; fechar com Escape e confirmar que o foco retorna com estilo de teclado ao campo ativo (start ou end no split).
- **Limpeza de data e estado desabilitado:** Limpar uma data selecionada acionando o botão de limpar via teclado (Enter/Space) e confirmar o retorno de foco ao input ativo; verificar que com `[disabled]="true"` o componente não abre o calendário, não recebe interação de ponteiro e exibe `cursor: not-allowed`.

### 3. Testes Automatizados

Não foram adicionados testes automatizados nesta alteração. Para executar as suítes existentes relacionadas:

```bash
npm test -- --runInBand --runTestsByPath \
  projects/ion/src/lib/picker/date-picker/date-picker-input/date-picker-input.component.spec.ts \
  projects/ion/src/lib/picker/date-picker/date-picker.component.spec.ts
```

## ⚠️ Riscos & Notas de Deploy

- **Breaking Changes:** Não. Os novos inputs (`valid`, `invalid`, `isOpen`, `activeSplitInput`, `monthLabelId`, `yearLabelId`, `labelledBy`) possuem valores padrão retrocompatíveis.
- **Feature Flag / Dependências:** N/A (utiliza `@angular/cdk/a11y` e `@angular/cdk/overlay` já presentes no projeto).
- **Observações:** Os tooltips dos controles de navegação do calendário (`ionTooltip` em `ion-control-picker`) não aparecem sobre o overlay aberto porque o `cdkConnectedOverlay` do Angular CDK renderiza o painel do calendário na Top Layer nativa do navegador (`popover="manual"` / `:popover-open`), que é pintada acima de qualquer elemento do DOM comum independentemente do z-index. Como a `tooltip.directive.ts` anexa o `<ion-tooltip>` diretamente ao `document.body` fora da Top Layer (além de não repassar `ionTooltipPosition` ao componente), o balão permanece atrás do calendário até que o `ionTooltip` passe a ser renderizado na mesma Top Layer (via Popover API ou `@angular/cdk/overlay`).
