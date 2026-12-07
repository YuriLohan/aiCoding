---
branch: <branch>
base: <base>
merge_base: <sha curto>
head_sha: <sha COMPLETO do head revisado>
destino: <task|feature|release>
veredito: <Aprovar | Aprovar com ressalvas | Solicitar mudanças>
modo: <completa|incremental|so-funcional>
data: <AAAA-MM-DD>
---

# Revisão: <branch> → <base>

**Veredito:** <emoji> <veredito> · 🔴 <n> crítico · 🟠 <n> importante · 🟡 <n> sugestão

## Resumo do que foi mexido
<3 a 6 linhas: objetivo da branch, componentes afetados, mudanças de comportamento/API, testes adicionados.>

## Achados

<!-- Agrupe por categoria. Omita categorias vazias. Ordene por severidade dentro de cada uma. -->

### Bugs / Lógica
#### <emoji> <título curto> · <Crítico|Importante|Sugestão> · confiança <nn>
- **Onde:** `<arquivo>:<linha>`
- **Problema:** <o que está errado e em que cenário quebra>
- **Regra:** <CLAUDE.md › seção | checklist › item | —>
- **Sugestão:** <correção objetiva; trecho curto de código se ajudar>
- **Status:** <🆕 Novo | ⏳ Pendente | ✅ Resolvido>  <!-- só no modo incremental -->

### Acessibilidade
### Convenções do projeto
### Testes
### SCSS / Tema
### API pública

## Teste funcional
<Status (passou | falhou | não compila | não executado: motivo | opcional | sem cenário) · testes ok/falha · telas ou seções da galeria testadas · caminho do spec `.ai/e2e/tests/<branch>.spec.ts` · limitações em 1 linha. Bugs encontrados aqui entram também em "Achados".>

## Pré-checagem automática
<Resumo dos achados do script: quantos confirmados, quantos descartados e por quê, resultado do prettier/jest se rodou, ícones fora da revisão.>

## Verificar manualmente
<Itens com confiança 50–79: uma linha cada, com arquivo:linha e o que conferir.>

## Fora do escopo
<Problemas que já existiam antes da branch (não afetam o veredito).>

## Histórico
- <AAAA-MM-DD> · <completa|incremental|so-funcional> · <sha curto> · <veredito> · funcional: <status>
