import { expect, test } from '@playwright/test';

test.describe('/shows-em-sao-paulo', () => {
  test.beforeEach(async ({ page }) => {
    // Antes da primeira navegação: nenhum teste depende do servidor de mídia.
    await page.route('**/crowd-background.mp4', (route) =>
      route.fulfill({ path: 'tests/e2e/fixtures/background-video.webm', contentType: 'video/webm' }));
    await page.goto('/shows-em-sao-paulo/');
    const decline = page.getByRole('button', { name: 'Recusar' });
    if (await decline.isVisible().catch(() => false)) {
      // Recusar desliga a medição, e isso recarrega a página.
      await Promise.all([page.waitForEvent('load'), decline.click()]);
    }
  });

  test('formulário leva show e cidade de origem até o envio do contato', async ({ page }) => {
    let body: Record<string, unknown> | undefined;
    await page.route('**/api/submit-contact', async (route) => {
      body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ json: { ok: true, requestId: 'test' } });
    });

    await page.getByLabel('Qual show você vai ver?').selectOption('outro');
    await page.getByLabel('Conte qual é o show').fill('Banda Teste');
    await page.getByLabel('De qual cidade você sai?').fill('Curitiba');
    await page.getByRole('button', { name: 'Falar com um consultor' }).click();

    const dialog = page.getByRole('dialog', { name: 'Fale com um consultor' });
    await expect(dialog).toContainText('Show em São Paulo: Banda Teste');
    await dialog.getByLabel('Nome').fill('Maria Silva');
    await dialog.getByLabel('WhatsApp').fill('11999990000');
    await dialog.getByRole('button', { name: 'Prefiro que me chamem' }).click();

    await expect(dialog).toContainText('Recebemos seu contato!');
    expect(body).toMatchObject({
      source: 'shows-sao-paulo',
      destination: 'Show em São Paulo: Banda Teste',
      originCity: 'Curitiba',
    });
  });

  test('botão do calendário abre o contato com o show escolhido', async ({ page }) => {
    const row = page.getByTestId('calendar-show').filter({ has: page.getByRole('button') }).last();
    const artist = await row.locator('p').first().innerText();
    await row.getByRole('button').click();
    await expect(page.getByRole('dialog', { name: 'Fale com um consultor' })).toContainText(`Show em São Paulo: ${artist}`);
  });

  test('não rola na horizontal no celular', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('vídeo de fundo pode ser iniciado e pausado pelo teclado', async ({ page }) => {
    // Sem autoplay, bloqueio do navegador não se confunde com defeito no botão.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();

    const video = page.locator('video');
    await page.getByRole('button', { name: 'Reproduzir vídeo de fundo' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0);

    await expect(page.getByRole('button', { name: 'Pausar vídeo de fundo' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Reproduzir vídeo de fundo' })).toBeFocused();
    expect(await video.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  });

  test('vídeo de fundo não começa sozinho para quem pede menos movimento', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Reproduzir vídeo de fundo' })).toBeVisible();
    expect(await page.locator('video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  });
});
