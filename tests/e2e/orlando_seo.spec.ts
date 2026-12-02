import { test, expect } from "@playwright/test";

test.describe("Orlando Landing SEO", () => {
  test("should have a single visible H1 with combined content", async ({
    page,
  }) => {
    await page.goto("/orlando");

    // Check for exactly one H1
    const h1s = page.locator("h1");
    await expect(h1s).toHaveCount(1);

    // Check that it is visible
    await expect(h1s).toBeVisible();

    // Check content (both descriptive and branding)
    const h1Text = await h1s.innerText();
    expect(h1Text).toMatch(/Pacote para Orlando 2027/i);
    expect(h1Text).toMatch(/Orlando/i);
    expect(h1Text).toMatch(/É SURREAL/i);

    // Verify it's not sr-only (check height/width/overflow)
    const box = await h1s.boundingBox();
    expect(box?.height).toBeGreaterThan(10);
    expect(box?.width).toBeGreaterThan(10);
  });

  // Regressão da #1328: o FAQ renderizava DEPOIS do rodapé (`<OrlandoApp>` —
  // que termina em `<OrlandoFooter>` — vinha antes dele em OrlandoLanding.tsx).
  // As cinco respostas de maior valor de conversão ficavam abaixo de "todos os
  // direitos reservados", onde a taxa de leitura é mínima. Desde a auditoria
  // de 01/12 o rodapé é o último bloco: o bloco institucional e os guias
  // passaram para dentro do <main>, antes dele.
  test('FAQ renderiza antes do rodapé', async ({ page }) => {
    await page.goto('/orlando/');
    await page.getByRole('heading', { level: 1 }).waitFor();

    const faq = page.locator('#faq');
    const footer = page.locator('.landing-orlando footer.main-footer');

    await expect(faq).toBeVisible();
    await expect(footer).toBeVisible();

    const faqBox = await faq.boundingBox();
    const footerBox = await footer.boundingBox();

    expect(faqBox?.y).toBeLessThan(footerBox?.y ?? 0);
  });

  // Companion da #1328: os 3 links que tiravam o visitante do funil bem no
  // ponto de maior intenção de conversão (cross-sell, blog, guia externo)
  // saíram do bloco institucional de SEO. Só o CTA de contato continua ali.
  test('bloco institucional de SEO não tem mais os links que vazavam o funil', async ({ page }) => {
    await page.goto('/orlando/');
    await page.getByRole('heading', { level: 1 }).waitFor();

    await expect(page.getByRole('link', { name: 'Ver pacote Beto Carrero' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ler dicas no blog' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Guia Oficial Visit Orlando' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Falar com especialista' })).toBeVisible();
  });

  // Auditoria 01/12 (P2): o <main> terminava no hero e deixava de fora seis
  // seções, inclusive os parques.
  test('todo o conteúdo fica num único <main>, com cabeçalho e rodapé fora', async ({ page }) => {
    await page.goto('/orlando/');
    await page.getByRole('heading', { level: 1 }).waitFor();

    const main = page.locator('main');
    await expect(main).toHaveCount(1);
    for (const selector of ['#features', '#parks', '#itinerary', '#faq']) {
      await expect(main.locator(selector), selector).toHaveCount(1);
    }
    await expect(main.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(main.getByRole('heading', { level: 2, name: 'Pacotes para Orlando sem improviso' })).toBeVisible();
    await expect(main.getByRole('heading', { level: 2, name: 'Guias para planejar' })).toBeVisible();
    await expect(main.locator('footer')).toHaveCount(0);
    await expect(main.locator('header')).toHaveCount(0);
  });

  test('atalho "Pular para o conteúdo" é o primeiro foco e leva o foco ao <main>', async ({ page }) => {
    await page.goto('/orlando/');
    await page.getByRole('heading', { level: 1 }).waitFor();

    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Pular para o conteúdo' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();

    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();

    // O próximo Tab sai do <main> para o primeiro controle dentro dele.
    await page.keyboard.press('Tab');
    const insideMain = await page.evaluate(() => !!document.activeElement?.closest('main'));
    expect(insideMain).toBe(true);
  });
});
