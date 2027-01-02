import { expect, test } from '@playwright/test';

test.describe('Lollapalooza: pedido de hospedagem', () => {
  test('redireciona a rota antiga com o ano', async ({ page }) => {
    await page.goto('/lollapalooza-2026');
    await expect(page).toHaveURL(/\/lollapalooza$/);
  });

  test('formulário leva dias e cidade de origem até o envio do contato', async ({ page }) => {
    let body: Record<string, unknown> | undefined;
    await page.route('**/api/submit-contact', async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ json: { ok: true, requestId: 'test' } });
    });

    await page.goto('/lollapalooza');
    const decline = page.getByRole('button', { name: 'Recusar' });
    if (await decline.isVisible().catch(() => false)) {
      // Recusar desliga a medição, e isso recarrega a página.
      await Promise.all([page.waitForEvent('load'), decline.click()]);
    }
    await page.locator('#btn-lolla-stay-hero').click();
    await expect(page).toHaveURL(/#hospedagem$/);

    await page.getByLabel('Sexta, 19/03').check();
    await page.getByLabel('Sábado, 20/03').check();
    await page.getByLabel('De qual cidade você sai?').fill('Curitiba');
    await page.getByRole('button', { name: 'Falar com um consultor' }).click();

    const dialog = page.getByRole('dialog', { name: 'Fale com um consultor' });
    await expect(dialog).toContainText('Lollapalooza Brasil 2027');
    await dialog.getByLabel('Nome').fill('Maria Silva');
    await dialog.getByLabel('WhatsApp').fill('11999990000');
    await dialog.getByRole('button', { name: 'Prefiro que me chamem' }).click();

    await expect(dialog).toContainText('Recebemos seu contato!');
    expect(body).toMatchObject({
      source: 'lollapalooza',
      destination: 'Hospedagem Lollapalooza Brasil 2027: 19 e 20 de março de 2027',
      originCity: 'Curitiba',
    });
  });

  test('não rola na horizontal no celular', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/lollapalooza');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
