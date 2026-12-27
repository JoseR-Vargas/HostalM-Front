import { expect } from './fixtures.js';

/*
 * The unit selects of /admin/sedes (SPEC 23): one Preline Advanced Select per sede and unit type, with the id
 * `unidades-{sedeId}-{tipo}` (the plugin's button is `…Toggle`). Their dropdowns are appended to <body>.
 */
export const unitToggle = (page, sedeId, tipo) => page.locator(`#unidades-${sedeId}-${tipo}Toggle`);
export const pickedUnit = (page) => page.getByTestId('unidad-elegida');

/** Picks a unit through the real plugin, as the user does. */
export async function pickUnit(page, unidadId, tipo = 'habitacion', sedeId = 's1') {
  await expect(page.locator(`#unidades-${sedeId}-${tipo}`)).toHaveAttribute('data-ready', 'true');
  await unitToggle(page, sedeId, tipo).click();
  const dropdown = page.locator('[data-hs-select-dropdown].opened');
  await dropdown.locator(`[data-value="${unidadId}"]`).click();
  await expect(dropdown).toHaveCount(0);
}

/** Opens the ⋯ menu named `menu` and picks the item named `item`. */
export async function act(page, menu, item) {
  await page.getByRole('button', { name: menu }).click();
  await page.getByRole('menuitem', { name: item }).click();
}
