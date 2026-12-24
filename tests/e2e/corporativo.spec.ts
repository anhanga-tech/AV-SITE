import { test, expect } from '@playwright/test';
import type { SubmitLeadRequest } from '../../types/leadCapture';
import { CorporativoPage } from './pages/CorporativoPage';

// CorpGlobe faz `import('globe.gl')` em runtime e busca uma textura em
// media.anhanga.tur.br — dependência externa + contexto WebGL que só existe
// para enfeitar o hero (aria-hidden). Em e2e isso é fonte de ruído (console
// errors) e de flakiness (WebGL headless, re-otimização de deps do Vite, fetch
// externo). Trocamos o módulo do globe.gl por um stub no-op encadeável, então o
// `import()` resolve, nada renderiza no canvas e nenhuma rede externa é tocada.
// A rota casa tanto o pré-bundle do Vite dev (`.vite/deps/globe__gl.js`) quanto
// um chunk de build (`globe.gl-HASH.js`) — mesma regex do teste de fallback,
// que sobrescreve isto abortando a rota (registro posterior tem precedência).
const GLOBE_MODULE_ROUTE = /globe(\.|__)gl/;
const GLOBE_STUB_MODULE = `
  export default function Globe() {
    window.__corpGlobeLifecycle = window.__corpGlobeLifecycle || [];
    window.__corpGlobeLifecycle.push('created');
    const api = new Proxy(function () {}, {
      get(_target, prop) {
        if (prop === 'onGlobeReady') return callback => {
          if (window.__delayGlobeTexture) window.addEventListener('texture-ready', callback, { once: true });
          else callback();
          return api;
        };
        if (prop === 'renderer') return () => null;
        if (prop === 'controls') return () => ({});
        if (prop === 'pauseAnimation') return () => {
          window.__corpGlobeLifecycle.push('paused');
          return api;
        };
        return () => api;
      },
      apply() { return api; },
      construct() { return api; },
    });
    return api;
  }
`;

async function stubCorpGlobe(page: import('@playwright/test').Page) {
  await page.route(GLOBE_MODULE_ROUTE, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: GLOBE_STUB_MODULE,
    })
  );
}

async function moveOverGlobe(page: import('@playwright/test').Page) {
  await expect(page.getByTestId('corp-globe-preview')).toBeVisible();
  await page.mouse.move(page.viewportSize()!.width - 100, 350);
}

test.describe('Corporativo Landing Page', () => {
  test.beforeEach(async ({ page }) => {
    await stubCorpGlobe(page);
  });

  test('should stop a stalled globe and ignore late texture readiness', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 823 });
    await page.clock.install();
    await page.addInitScript(() => { Object.assign(window, { __delayGlobeTexture: true }); });
    await new CorporativoPage(page).goto();
    await moveOverGlobe(page);
    const lifecycle = () => page.evaluate(() =>
      (window as Window & { __corpGlobeLifecycle?: string[] }).__corpGlobeLifecycle
    );
    await expect.poll(lifecycle).toEqual(['created']);
    await page.clock.fastForward(10_001);
    expect(await lifecycle()).toEqual(['created', 'paused']);
    await page.evaluate(() => window.dispatchEvent(new Event('texture-ready')));
    await page.clock.fastForward(100);
    await expect(page.getByTestId('corp-globe-preview')).toBeVisible();
    await page.setViewportSize({ width: 412, height: 823 });
    await expect(page.getByTestId('corp-globe-preview')).toHaveCount(0);
    expect(await lifecycle()).toEqual(['created', 'paused']);
  });

  test('should only load the globe on desktop and stop it when the viewport shrinks', async ({ page }) => {
    const globeRequests: string[] = [];
    page.on('request', request => {
      if (GLOBE_MODULE_ROUTE.test(request.url()) || request.url().includes('earth-night') || request.url().includes('corp-globe.svg')) {
        globeRequests.push(request.url());
      }
    });
    const lifecycle = () => page.evaluate(() =>
      (window as Window & { __corpGlobeLifecycle?: string[] }).__corpGlobeLifecycle ?? []
    );

    await page.setViewportSize({ width: 412, height: 823 });
    await new CorporativoPage(page).goto();
    // Wait for hydration, not just the prerendered heading, before asserting
    // that the asynchronous globe import never started.
    await expect.poll(() => page.evaluate(() =>
      (window.dataLayer || []).some(event =>
        event && typeof event === 'object' && 'event' in event && event.event === 'landing_view'
      )
    )).toBe(true);
    await page.setViewportSize({ width: 1023, height: 823 });
    await page.waitForTimeout(500);
    expect(globeRequests).toEqual([]);
    expect(await lifecycle()).toEqual([]);

    await page.setViewportSize({ width: 1024, height: 823 });
    await expect(page.getByTestId('corp-globe-preview')).toBeVisible();
    await page.mouse.move(100, 350);
    expect(globeRequests.every(url => url.includes('corp-globe.svg'))).toBe(true);
    await moveOverGlobe(page);
    await expect(page.getByTestId('corp-globe-preview')).toHaveCount(0);
    await expect.poll(async () => (await lifecycle()).includes('created')).toBe(true);
    expect(globeRequests.some(url => GLOBE_MODULE_ROUTE.test(url))).toBe(true);
    const beforeShrink = await lifecycle();

    await page.setViewportSize({ width: 412, height: 823 });
    await expect.poll(async () => (await lifecycle()).filter(event => event === 'paused').length)
      .toBeGreaterThan(beforeShrink.filter(event => event === 'paused').length);

    const beforeExpand = await lifecycle();
    await page.setViewportSize({ width: 1280, height: 823 });
    await moveOverGlobe(page);
    await expect.poll(async () => (await lifecycle()).filter(event => event === 'created').length)
      .toBeGreaterThan(beforeExpand.filter(event => event === 'created').length);
  });

  test('should push correct dataLayer event on landing view', async ({ page }) => {
    const landing = new CorporativoPage(page);
    await landing.goto();

    await expect
      .poll(() =>
        page.evaluate(() =>
          (window.dataLayer || []).find(
            e => e && typeof e === 'object' && 'event' in e && e.event === 'landing_view'
          ) || null
        )
      )
      .toMatchObject({
        event: 'landing_view',
        campaign: 'corporativo',
        landing_type: 'b2b',
      });
  });

  test('should validate required fields in the lead form', async ({ page }) => {
    const landing = new CorporativoPage(page);
    await landing.goto();

    await landing.submit();

    await landing.expectError('Informe seu nome.');
    await expect(page.getByText('Aceite obrigatório')).toHaveCount(0);

    // O erro precisa estar associado ao input via aria-describedby para leitores de tela.
    await expect(landing.firstNameInput).toHaveAttribute('aria-describedby', 'firstName-error');
    await expect(page.locator('#firstName-error')).toHaveText('Informe seu nome.');
  });

  test('should block submit when LGPD consent is not accepted', async ({ page }) => {
    const corpRequests: string[] = [];
    page.on('requestfinished', (req) => {
      const url = req.url();
      if (/\/api\/submit-lead(-sf)?$/.test(url)) {
        corpRequests.push(url);
      }
    });

    const landing = new CorporativoPage(page);
    await landing.goto();

    await landing.fillForm({
      firstName: 'Sem',
      lastName: 'Consentimento',
      email: 'sem@consentimento.com.br',
      whatsapp: '(11) 98831-4487',
      empresa: 'Sem Consent LTDA',
      cargo: 'Tester',
      acceptLGPD: false,
    });

    await expect(landing.lgpdCheckbox).not.toBeChecked();

    await landing.submit();

    await landing.expectError('Para enviar, marque a autorização de uso dos seus dados.');
    // Erro de validação é do cliente: o fallback de WhatsApp é só para falha de envio.
    await expect(landing.errorAlert.getByRole('link', { name: /WhatsApp/ })).toHaveCount(0);

    await page.waitForTimeout(300);
    expect(corpRequests).toEqual([]);
  });

  test('should offer WhatsApp fallback without leaking upstream error when submit fails', async ({ page }) => {
    await page.route('**/api/submit-lead', async route => {
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, code: 'ODOO_ERROR', error: 'upstream detail xyz' }),
      });
    });

    const landing = new CorporativoPage(page);
    await landing.goto();
    await landing.fillForm({
      firstName: 'Falha',
      lastName: 'Envio',
      email: 'falha@empresa.com.br',
      whatsapp: '(11) 98831-4487',
      empresa: 'Empresa Teste LTDA',
      cargo: 'QA',
    });

    await landing.submit();

    await landing.expectError('Tivemos um problema do nosso lado');
    await expect(landing.errorAlert).not.toContainText('upstream detail xyz');
    const fallback = landing.errorAlert.getByRole('link', { name: 'Falar com a gente no WhatsApp' });
    await expect(fallback).toBeVisible();
    await expect(fallback).toHaveAttribute('href', /wa\.me|whatsapp/);
    // Mesmo funil de contato dos outros CTAs corporativos: conta como specialist_cta_click.
    await expect(fallback).toHaveClass(/\bbtn-specialist\b/);
  });

  test('should capture corporate lead and trigger dataLayer events', async ({ page }) => {
    const landing = new CorporativoPage(page);
    let submitPayload: SubmitLeadRequest | null = null;

    await page.route('**/api/submit-lead', async route => {
      submitPayload = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, requestId: 'corp-123' }),
      });
    });

    await landing.goto();
    await landing.fillForm({
      firstName: 'Maria',
      lastName: 'Santos',
      email: 'maria@empresa.com.br',
      whatsapp: '(11) 98831-4487',
      empresa: 'Empresa Teste LTDA',
      cargo: 'Sócia',
    });

    await landing.submit();

    await landing.expectSuccess();

    const payload = submitPayload as unknown as SubmitLeadRequest;
    expect(payload).toBeTruthy();
    expect(payload).toMatchObject({
      firstName: 'Maria',
      lastName: 'Santos',
      email: 'maria@empresa.com.br',
      whatsapp: '+5511988314487',
      destination: 'Corporativo',
    });
    expect(payload.bantSummary).toContain('Lead corporativo');
    expect(payload.bantSummary).toContain('Empresa Teste LTDA');
    expect(payload.bantSummary).toContain('Sócia');

    const formSubmissionEvent = await page.evaluate(() =>
      (window.dataLayer || []).find(e => e.event === 'form_submission')
    );
    expect(formSubmissionEvent).toMatchObject({
      event: 'form_submission',
      form_type: 'corporate_lead',
    });
  });

  test('should not leak form data to HubSpot tracking', async ({ page }) => {
    const hubspotRequests: string[] = [];

    page.on('requestfinished', (req) => {
      const url = req.url();
      if (/hubspot|hsforms|hscollectedforms|hs-scripts|hs-analytics|hs-banner|usemessages/i.test(url)) {
        hubspotRequests.push(url);
      }
    });

    await page.route('**/api/submit-lead', async route => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, requestId: 'corp-no-leak' }),
      });
    });

    const landing = new CorporativoPage(page);
    await landing.goto();
    await landing.fillForm({
      firstName: 'Teste',
      lastName: 'Regressão',
      email: 'regressao@teste.com.br',
      whatsapp: '(11) 99999-0000',
      empresa: 'Empresa Fictícia',
      cargo: 'QA',
    });

    await landing.submit();
    await landing.expectSuccess();

    await page.waitForTimeout(500);

    expect(hubspotRequests).toEqual([]);
  });

  for (const mode of ['saveData', '3g', 'reduced motion']) {
    test(`should keep the static globe under ${mode}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 823 });
      await page.addInitScript(mode => {
        Object.defineProperty(navigator, 'connection', {
          value: { saveData: mode === 'saveData', effectiveType: mode === '3g' ? '3g' : '4g' },
        });
      }, mode);
      if (mode === 'reduced motion') await page.emulateMedia({ reducedMotion: 'reduce' });

      const downloads: string[] = [];
      page.on('request', request => {
        if (GLOBE_MODULE_ROUTE.test(request.url()) || request.url().includes('earth-night')) {
          downloads.push(request.url());
        }
      });
      await new CorporativoPage(page).goto();
      await moveOverGlobe(page);
      await page.waitForLoadState('networkidle');
      await expect.poll(() => page.getByTestId('corp-globe-preview').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      expect(downloads).toEqual([]);
    });
  }

  test('should show fallback when globe.gl fails to load', async ({ page, isMobile }) => {
    // O globo (e seu fallback) só é montado em telas lg+ — o wrapper em
    // CorpHero usa `hidden lg:block`. Em viewports mobile fica display:none
    // por design, então a asserção de visibilidade só vale no desktop.
    test.skip(isMobile, 'Globo é decorativo desktop-only (hidden lg:block)');

    // Sobrescreve o stub no-op do beforeEach: registrado depois, tem precedência
    // no Playwright, então aqui o módulo falha de fato e exercita o catch → fallback.
    await page.route(/globe(\.|__)gl|three-globe/, route => route.abort());

    const landing = new CorporativoPage(page);
    await landing.goto();

    await moveOverGlobe(page);
    await expect(page.getByTestId('corp-globe-fallback')).toBeVisible();
  });

  test('should keep section content visible under reduced motion', async ({ page }) => {
    // PRODUCT.md: "Reduced motion não é opcional." Reveal-on-scroll must not
    // gate visibility — with motion reduced, sections should read immediately.
    await page.emulateMedia({ reducedMotion: 'reduce' });

    const landing = new CorporativoPage(page);
    await landing.goto();

    const heroHeading = page.getByRole('heading', { level: 1 });
    await expect(heroHeading).toBeVisible();

    const pillarsHeading = page.getByRole('heading', { name: /escolhem a Anhangá/i });
    await pillarsHeading.scrollIntoViewIfNeeded();
    await expect(pillarsHeading).toBeVisible();
    // opacity isn't inherited, so walk every ancestor and take the minimum —
    // a framer-hidden wrapper higher up would otherwise pass a single-level check.
    await expect
      .poll(() =>
        pillarsHeading.evaluate(el => {
          let current: HTMLElement | null = el as HTMLElement;
          let minOpacity = 1;
          while (current) {
            const opacity = parseFloat(getComputedStyle(current).opacity);
            if (!Number.isNaN(opacity)) {
              minOpacity = Math.min(minOpacity, opacity);
            }
            current = current.parentElement;
          }
          return minOpacity;
        })
      )
      .toBeGreaterThan(0.95);

    const processHeading = page.getByRole('heading', { name: /3 passos/i });
    await processHeading.scrollIntoViewIfNeeded();
    await expect(processHeading).toBeVisible();
  });

  test('should handle navigation to #contato anchor', async ({ page, isMobile }) => {
    const landing = new CorporativoPage(page);
    await landing.goto();

    await landing.contactAnchor.click();

    await expect(page).toHaveURL(/#contato$/);

    await page.waitForLoadState('networkidle');

    if (isMobile) {
      await expect(page.locator('#contato')).toBeInViewport();
    } else {
      await expect(landing.firstNameInput).toBeInViewport();
    }
  });
});
