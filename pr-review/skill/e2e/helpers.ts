/**
 * Helpers do teste funcional da skill pr-review.
 * Copiado para .ai/e2e/tests/_e2e.ts a cada execução. Importe com:  import { test, expect, ... } from './_e2e';
 *
 * Galerias (design system): cada seção é uma <section> com um <h2>, e cada exemplo tem um <h3>.
 * Apps comuns: use page.goto('/rota') e localize a tela por getByRole/getByTestId.
 * Overlays (calendário, dropdown, popover, modal) são renderizados pelo CDK em .cdk-overlay-container, fora da seção.
 */
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

type Fixtures = { errosConsole: string[] };

/** `test` com a fixture `errosConsole`: erros de console e exceções não tratadas da página. */
export const test = base.extend<Fixtures>({
  errosConsole: async ({ page }, use) => {
    const erros: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    page.on('pageerror', (e) => erros.push(`pageerror: ${e.message}`));
    await use(erros);
  },
});
export { expect };

/** Abre a galeria (URL inicial) e devolve a <section> cuja <h2> contém `titulo`. */
export async function abrirGaleria(page: Page, titulo: string): Promise<Locator> {
  await page.goto('/');
  const h2 = page.getByRole('heading', { level: 2, name: titulo }).first();
  await expect(h2, `galeria "${titulo}" não encontrada`).toBeVisible({ timeout: 30_000 });
  const secao = h2.locator('xpath=ancestor::section[1]');
  await secao.scrollIntoViewIfNeeded();
  return secao;
}

/** Bloco de um exemplo da galeria: o elemento pai do <h3> com esse título exato (ex.: "Joined Date Picker"). */
export function exemplo(secao: Locator, tituloH3: string): Locator {
  return secao.getByRole('heading', { level: 3, name: tituloH3, exact: true }).locator('xpath=..');
}

/** Container de overlays do Angular CDK (calendários, dropdowns, popovers, modais). */
export const overlay = (page: Page): Locator => page.locator('.cdk-overlay-container');

/** Elemento com foco agora. */
export const focado = (page: Page): Locator => page.locator(':focus');

/** Pressiona teclas em sequência no elemento focado. */
export async function teclas(page: Page, ...lista: string[]): Promise<void> {
  for (const t of lista) await page.keyboard.press(t);
}

/** Falha se houve erro de console/exceção (ignora padrões passados em `ignorar`). */
export function semErrosNoConsole(erros: string[], ignorar: RegExp[] = []): void {
  const relevantes = erros.filter((e) => !ignorar.some((r) => r.test(e)));
  expect(relevantes, `Erros no console:\n${relevantes.join('\n')}`).toEqual([]);
}

/**
 * Varredura de acessibilidade (axe, WCAG 2.1 A/AA) restrita a um trecho da página.
 * Falha só com violações "serious" ou "critical"; as demais vão anexadas ao relatório.
 */
export async function verificarA11y(page: Page, alvo: Locator, nome = 'alvo'): Promise<void> {
  const marca = `e2e-${nome.replace(/\W+/g, '-')}`;
  await alvo.first().evaluate((el, m) => el.setAttribute('data-e2e-alvo', m), marca);
  const r = await new AxeBuilder({ page })
    .include(`[data-e2e-alvo="${marca}"]`)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const graves = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const resumo = (vs: typeof r.violations) =>
    vs.map((v) => `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nó(s)) → ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`).join('\n');
  if (r.violations.length) await test.info().attach(`axe-${nome}`, { body: resumo(r.violations), contentType: 'text/plain' });
  expect(graves, `Violações de acessibilidade graves em ${nome}:\n${resumo(graves)}`).toEqual([]);
}
