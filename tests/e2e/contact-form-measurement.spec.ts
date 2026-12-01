import { expect, test, type Page, type Route } from '@playwright/test';
import { seedRegisteredAdsConsent } from './helpers/seedAdsConsent';

/*
  Auditoria 01/12 (P1 mensuração), parte que dá para validar sem ambiente
  isolado: o que o navegador envia a /api/submit-contact e o que empurra no
  dataLayer em cada caso, no fluxo móvel /contato/ → Começar Planejamento →
  Prefiro que me chamem.

  Isto prova o evento no navegador. NÃO prova a recepção pelo GA4 (Zaraz não
  roda fora da zona anhanga.tur.br) nem o registro no Odoo; a classificação
  de origem/meio no servidor está coberta em tests/odoo-lead-mapping.test.ts e
  tests/submit-contact.test.ts.
*/

// Largura móvel (412) sem isMobile, que o Firefox não suporta: o projeto
// 'Mobile Chrome' do CI cobre a emulação completa.
test.use({ viewport: { width: 412, height: 823 } });

interface Captured {
  posts: Record<string, unknown>[];
}

async function mockSubmit(page: Page, status: number): Promise<Captured> {
  const captured: Captured = { posts: [] };
  await page.route('**/api/submit-contact', async (route: Route) => {
    captured.posts.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(status === 200
        ? { ok: true, requestId: 'req_measurement_e2e' }
        : { ok: false, requestId: 'req_measurement_e2e', code: 'ODOO_ERROR', error: 'Não foi possível enviar sua mensagem. Tente novamente.' }),
    });
  });
  return captured;
}

async function submitCallback(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Começar Planejamento' }).click();
  await page.locator('#contact-firstName').fill(name);
  await page.locator('#contact-whatsapp').fill('11955021519');
  await page.getByRole('button', { name: /^prefiro que me chamem$/i }).click();
}

async function dataLayerEvents(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(() =>
    ((window as unknown as { dataLayer?: Array<Record<string, unknown>> }).dataLayer ?? [])
      .filter((e) => e && typeof e.event === 'string')
      .map((e) => ({ ...e })),
  );
}

function count(events: Array<Record<string, unknown>>, name: string): number {
  return events.filter((e) => e.event === name).length;
}

test.describe('Medição do formulário de contato (navegador)', () => {
  test('busca orgânica: entrada pelo Google sem campanha envia landing_channel=organic_search', async ({ page }) => {
    const captured = await mockSubmit(page, 200);
    await page.goto('/contato/', { referer: 'https://www.google.com/' });
    await submitCallback(page, 'TESTE Organico E2E');

    await expect.poll(() => captured.posts.length).toBe(1);
    const body = captured.posts[0];
    expect((body.tracking as { extras?: Record<string, string> }).extras?.landing_channel).toBe('organic_search');
    expect(body.utms).toMatchObject({ utm_source: null, utm_medium: null, utm_campaign: null });

    await expect.poll(async () => count(await dataLayerEvents(page), 'submit_success')).toBe(1);
    const events = await dataLayerEvents(page);
    expect(count(events, 'submit_attempt')).toBe(1);
    const leads = events.filter((e) => e.event === 'generate_lead');
    expect(leads).toHaveLength(1);
    expect(leads[0].event_id).toBe(body.eventId);
  });

  test('acesso direto limpo: sem UTM, sem recibo e sem marca de orgânico', async ({ page }) => {
    const captured = await mockSubmit(page, 200);
    await page.goto('/contato/');
    await submitCallback(page, 'TESTE Direto E2E');

    await expect.poll(() => captured.posts.length).toBe(1);
    const body = captured.posts[0];
    expect(body.utms).toMatchObject({ utm_source: null, utm_medium: null, utm_campaign: null });
    expect(body.attributionConsent ?? null).toBeNull();
    expect((body.tracking as { extras?: Record<string, string> }).extras?.landing_channel).toBeUndefined();

    await expect.poll(async () => count(await dataLayerEvents(page), 'submit_success')).toBe(1);
    const events = await dataLayerEvents(page);
    expect(count(events, 'generate_lead')).toBe(1);
  });

  test('campanha com consentimento registrado: UTM e recibo chegam no envio e no generate_lead', async ({ page }) => {
    await seedRegisteredAdsConsent(page);
    const captured = await mockSubmit(page, 200);
    await page.goto('/contato/?utm_source=auditoria&utm_medium=teste&utm_campaign=e2e-medicao-0112');
    await submitCallback(page, 'TESTE Campanha E2E');

    await expect.poll(() => captured.posts.length).toBe(1);
    const body = captured.posts[0];
    expect(body.utms).toMatchObject({ utm_source: 'auditoria', utm_medium: 'teste', utm_campaign: 'e2e-medicao-0112' });
    expect(body.attributionConsent).toBeTruthy();

    await expect.poll(async () => count(await dataLayerEvents(page), 'submit_success')).toBe(1);
    const lead = (await dataLayerEvents(page)).find((e) => e.event === 'generate_lead');
    expect(lead).toMatchObject({ event_id: body.eventId, utm_source: 'auditoria', utm_medium: 'teste', utm_campaign: 'e2e-medicao-0112' });
  });

  test('falha controlada: uma tentativa, sem confirmação nem generate_lead', async ({ page }) => {
    const captured = await mockSubmit(page, 502);
    await page.goto('/contato/');
    await submitCallback(page, 'TESTE Falha E2E');

    await expect.poll(() => captured.posts.length).toBe(1);
    await expect.poll(async () => count(await dataLayerEvents(page), 'submit_failure')).toBe(1);
    const events = await dataLayerEvents(page);
    expect(count(events, 'submit_attempt')).toBe(1);
    expect(count(events, 'submit_success')).toBe(0);
    expect(count(events, 'generate_lead')).toBe(0);
    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
    expect(captured.posts).toHaveLength(1);
  });
});
