import { expect, test } from '@playwright/test';

// PR #2199: o link do guia de custo fica dentro da resposta do FAQ. Com o
// painel fechado (aria-hidden, invisível), ele não pode receber foco pelo Tab.
test('link do guia de custo do Beto Carrero só é focável com a resposta aberta', async ({ page }) => {
  await page.goto('/beto-carrero/');
  const link = page.getByRole('link', { name: 'Guia: quanto custa o Beto Carrero World em 2026' });
  const question = page.getByRole('button', { name: /Quanto custa em média um pacote para o Beto Carrero/ });

  // A pergunta de preço é a primeira e abre por padrão.
  await expect(question).toHaveAttribute('aria-expanded', 'true');
  await expect(link).toBeVisible();
  await expect(link).not.toHaveAttribute('tabindex', '-1');

  await question.click();
  await expect(question).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('a[href="/blog/quanto-custa-beto-carrero-world-2026/"][tabindex="-1"]')).toHaveCount(1);

  await question.click();
  await expect(link).toBeVisible();
  await expect(link).not.toHaveAttribute('tabindex', '-1');
});
