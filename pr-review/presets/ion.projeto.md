# Checklist específico: Ion (design system Angular da Brisanet)

Complementa o checklist geral da skill. Vale só para este repositório.

## Biblioteca publicada no npm
- Todo componente/diretiva/serviço novo precisa ser exportado em `projects/ion/src/public-api.ts`.
- Tipos novos ficam em `projects/ion/src/lib/core/types/` e também são exportados.
- Mudança em input, output ou tipo exportado é breaking change para quem consome o Ion: só com intenção explícita no ticket.

## Acessibilidade
- WCAG 2.1 AA é obrigatório em todo componente do Ion.

## Tema
- Cores, espaçamentos e fontes vêm de `projects/ion/src/styles/` (tokens). Nada de valor fixo em SCSS de componente.
- Arquivo de tema `_<nome>.theme.scss` coerente com os temas existentes (light, dark e as variações v2).

## Picker / datas
- Fuso horário, virada de mês/ano, ano bissexto, anos negativos ou muito grandes, `min`/`max` e datas desabilitadas.

## Galeria (`projects/ion-test-app/`)
- Mudança visual em componente deveria vir com exemplo na galeria correspondente (é ela que o teste funcional usa).
- Código da galeria não vai para o npm: problemas lá são no máximo Sugestão.
