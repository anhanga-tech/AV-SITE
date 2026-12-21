import { expect, test } from '@playwright/test';

// Roda com playwright.prerender.config.ts: só o HTML gerado no build hidrata.
// O mapa (Leaflet) não existe no prerender; se o servidor e a primeira passada do
// cliente divergirem, o React descarta a landing inteira e renderiza de novo.
test('/shows-em-sao-paulo hidrata sem divergência e depois mostra o mapa', async ({ page }) => {
  const hydrationErrors: string[] = [];
  const collect = (text: string) => {
    if (/hydrat|Minified React error #(418|419|421|422|423|425)/i.test(text)) hydrationErrors.push(text);
  };
  page.on('console', (message) => collect(message.text()));
  page.on('pageerror', (error) => collect(error.message));

  await page.goto('/shows-em-sao-paulo/');
  await expect(page.locator('html')).toHaveAttribute('data-prerendered', 'true');
  await expect(page.locator('.leaflet-container')).toBeAttached();
  expect(hydrationErrors).toEqual([]);
});
