import { test, expect, type Page } from '@playwright/test';

const CHOICE_KEY = 'anhanga_cookie_consent';

async function waitForRegisteredAdsConsent(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    try {
      const raw = localStorage.getItem('anhanga_cookie_consent_meta');
      return Boolean(raw && JSON.parse(raw).registered === true);
    } catch {
      return false;
    }
  })).toBe(true);
}

test.describe('Cookie Consent Banner (CMP)', () => {
  // Timeout por teste: suficiente para navegações lentas, mas falha rápido em hangs
  test.setTimeout(15000);

  test.beforeEach(async ({ page }) => {
    await page.route('**/api/consent', async (route) => {
      const body = route.request().postDataJSON() as { action?: string; subjectKey?: string; eventId?: string } | null;
      const revoked = body?.action === 'revoke';
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          eventId: body?.eventId,
          subjectKey: body?.subjectKey,
          effective: revoked ? 'revoke' : 'grant',
          registered: !revoked,
        }),
      });
    });

    // Limpa o consentimento apenas na primeira navegação do teste.
    // A flag de sessionStorage impede que reloads dentro do mesmo teste
    // apaguem o consentimento salvo pelo clique (sessionStorage sobrevive a reloads).
    await page.addInitScript((key) => {
      if (sessionStorage.getItem('_cmp_test_init')) return;
      sessionStorage.setItem('_cmp_test_init', '1');
      localStorage.removeItem(key);
      localStorage.removeItem(key + '_meta');
    }, CHOICE_KEY);
  });

  // --- Visibilidade ---

  test('banner aparece na primeira visita', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();
  });

  test('banner tem botões "Aceitar" e "Recusar" com peso visual idêntico', async ({ page }) => {
    await page.goto('/');
    const accept = page.getByRole('button', { name: 'Aceitar' });
    const decline = page.getByRole('button', { name: 'Recusar' });

    await expect(accept).toBeVisible();
    await expect(decline).toBeVisible();

    // Ambos devem ter a mesma classe de border (sem cor primária exclusiva em um deles)
    const acceptClass = await accept.getAttribute('class') ?? '';
    const declineClass = await decline.getAttribute('class') ?? '';
    expect(acceptClass).toEqual(declineClass);
  });

  test('botões "Aceitar" e "Recusar" cumprem o piso de touch target de 44px', async ({ page }) => {
    await page.goto('/');
    const accept = page.getByRole('button', { name: 'Aceitar' });
    const decline = page.getByRole('button', { name: 'Recusar' });

    const acceptBox = await accept.boundingBox();
    const declineBox = await decline.boundingBox();
    expect(acceptBox).not.toBeNull();
    expect(declineBox).not.toBeNull();
    expect(acceptBox!.height).toBeGreaterThanOrEqual(44);
    expect(declineBox!.height).toBeGreaterThanOrEqual(44);
  });

  // --- Aceitar ---

  test('clicar "Aceitar" fecha o banner e salva "marketing" no localStorage', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();

    const value = await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY);
    expect(value).toBe('marketing');
  });

  test('após aceitar, recarregar não mostra o banner', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await waitForRegisteredAdsConsent(page);
    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();
  });

  test('após aceitar, metadados são gravados com timestamp e version', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();

    const meta = await page.evaluate(() => {
      const raw = localStorage.getItem('anhanga_cookie_consent_meta');
      return raw ? JSON.parse(raw) : null;
    });
    expect(meta).not.toBeNull();
    expect(meta.version).toBe('1');
    expect(meta.choice).toBe('marketing');
    expect(() => new Date(meta.timestamp)).not.toThrow();
  });

  test('ponte notifica aceite antes de enfileirar marketing_consent_granted', async ({ page }) => {
    await page.goto('/');

    await page.evaluate(() => {
      type ConsentChoice = string | null;
      type DataLayerEntry = { event?: string; anhanga_marketing_consent?: boolean };
      type TestWindow = Window & {
        dataLayer: DataLayerEntry[];
        addAnhangaConsentListener: (callback: (choice: ConsentChoice) => void) => void;
        __consentBridgeCalls: Array<{ choice: ConsentChoice; eventAlreadyQueued: boolean }>;
        __consentBridgeErrors: Array<{ message: string; error: string }>;
        __restoreConsentConsoleError: () => void;
      };

      const testWindow = window as unknown as TestWindow;
      testWindow.__consentBridgeCalls = [];
      testWindow.__consentBridgeErrors = [];
      const originalConsoleError = console.error;
      console.error = (message: unknown, error: unknown) => {
        testWindow.__consentBridgeErrors.push({
          message: String(message),
          error: error instanceof Error ? error.message : String(error),
        });
      };
      testWindow.__restoreConsentConsoleError = () => {
        console.error = originalConsoleError;
      };
      testWindow.addAnhangaConsentListener((choice) => {
        testWindow.__consentBridgeCalls.push({
          choice,
          eventAlreadyQueued: testWindow.dataLayer.some(
            (entry) => entry.event === 'marketing_consent_granted'
          ),
        });
      });

      // Um assinante defeituoso não pode impedir o restante do fluxo.
      testWindow.addAnhangaConsentListener(() => {
        throw new Error('synthetic listener failure');
      });
    });

    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect.poll(() => page.evaluate(() => {
      type DataLayerEntry = { event?: string };
      return (window as unknown as { dataLayer: DataLayerEntry[] }).dataLayer.some(
        (entry) => entry.event === 'marketing_consent_granted',
      );
    })).toBe(true);

    const result = await page.evaluate(() => {
      type DataLayerEntry = { event?: string; anhanga_marketing_consent?: boolean };
      type TestWindow = Window & {
        dataLayer: DataLayerEntry[];
        __consentBridgeCalls: Array<{ choice: string | null; eventAlreadyQueued: boolean }>;
        __consentBridgeErrors: Array<{ message: string; error: string }>;
        __restoreConsentConsoleError: () => void;
      };
      const testWindow = window as unknown as TestWindow;
      const result = {
        calls: testWindow.__consentBridgeCalls,
        errors: testWindow.__consentBridgeErrors,
        consentEvent: testWindow.dataLayer.find(
          (entry) => entry.event === 'marketing_consent_granted'
        ),
      };
      testWindow.__restoreConsentConsoleError();
      return result;
    });

    expect(result.calls).toEqual([
      { choice: null, eventAlreadyQueued: false },
      { choice: 'marketing', eventAlreadyQueued: false },
    ]);
    expect(result.errors).toEqual([
      { message: 'Anhangá consent listener failed', error: 'synthetic listener failure' },
      { message: 'Anhangá consent listener failed', error: 'synthetic listener failure' },
    ]);
    expect(result.consentEvent).toEqual({
      event: 'marketing_consent_granted',
      anhanga_marketing_consent: true,
    });
  });

  // --- Recusar ---

  test('clicar "Recusar" fecha o banner e salva "essential" no localStorage', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Recusar' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();

    const value = await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY);
    expect(value).toBe('essential');
  });

  test('após recusar, a página recarrega sem o banner', async ({ page }) => {
    await page.goto('/');
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Recusar' }).click(),
    ]);
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();
  });

  test('"Recusar" também desliga a medição e apaga o identificador analítico', async ({ page }) => {
    await page.goto('/');
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Recusar' }).click(),
    ]);
    // utm-tracking.js roda 1,5 s depois do load; o cid não pode voltar por ele.
    await page.waitForFunction(() => sessionStorage.getItem('anhanga_tracking_data') !== null);
    const cookies = await page.evaluate(() => document.cookie);
    expect(cookies).toContain('anhanga_analytics_optout=1');
    expect(cookies).not.toContain('anhanga_ga_cid=');
  });

  // --- Apresentação determinística (#1605) ---

  test('quem já escolheu não vê o banner em nenhum frame (sem flash)', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await waitForRegisteredAdsConsent(page);

    // O banner é renderizado no HTML/primeiro render independentemente da escolha —
    // o gate de pré-paint do index.html é quem o esconde. Amostrar a visibilidade a
    // cada frame desde antes do primeiro paint prova que ele nunca chega a aparecer.
    await page.addInitScript(() => {
      const testWindow = window as unknown as { __bannerEverVisible: boolean };
      testWindow.__bannerEverVisible = false;
      const sample = () => {
        const banner = document.querySelector('#cookie-consent-banner');
        if (banner && banner.getClientRects().length > 0) testWindow.__bannerEverVisible = true;
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });

    await page.reload();
    await expect(page.getByRole('button', { name: 'Gerenciar cookies' })).toBeVisible();

    const everVisible = await page.evaluate(
      () => (window as unknown as { __bannerEverVisible: boolean }).__bannerEverVisible
    );
    expect(everVisible).toBe(false);
  });

  test('o gate de pré-paint devolve o controle ao React depois da hidratação', async ({ page }) => {
    await page.goto('/');
    // Sem escolha: o gate marca "unset" e o banner aparece normalmente.
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();

    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();

    // Com o banner fechado, o atributo sai do <html>: se ficasse como "set", a regra
    // inline esconderia o banner reaberto pelo "Gerenciar cookies".
    await expect
      .poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-cookie-consent')))
      .toBe(false);

    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();
  });

  test('Aceitar fecha o banner mesmo quando o localStorage recusa a escrita', async ({ page }) => {
    // Modo privado / storage cheio: setConsent() engole a falha de escrita de propósito.
    // A visibilidade não pode depender de reler a escolha, senão o overlay fixo fica
    // impossível de dispensar justamente para quem não consegue persistir nada.
    // Só o localStorage falha: `Storage.prototype` é compartilhado com o sessionStorage, e
    // derrubá-lo inteiro quebraria o init script de limpeza do beforeEach (que usa
    // sessionStorage) caso a ordem dos init scripts mudasse.
    await page.addInitScript(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function patchedSetItem(key: string, value: string) {
        if (this === window.localStorage) {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        return originalSetItem.call(this, key, value);
      };
    });

    await page.goto('/');
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();

    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();

    const stored = await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY);
    expect(stored).toBeNull();
  });

  test('um reset reabre o banner mesmo com o gate de pré-paint ainda ativo', async ({ page }) => {
    // Reproduz a consequência observável da corrida de montagem: um reset bufferizado
    // drenado no mesmo commit da hidratação nunca passa por um render `visible=false`, então
    // `data-cookie-consent="set"` continuaria no <html> e a regra inline esconderia o banner
    // reaberto. A corrida em si não é reproduzível a partir do harness (depende da ordem dos
    // efeitos de montagem), então o atributo é recolocado à mão para deixar a página no
    // mesmo estado; o que se prova aqui é o invariante do fix: todo reset libera o gate.
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();

    await page.evaluate(() =>
      document.documentElement.setAttribute('data-cookie-consent', 'set')
    );

    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.hasAttribute('data-cookie-consent'))
    ).toBe(false);
  });

  // --- Convivência com elementos flutuantes e ordem do DOM ---

  test('banner visível define --cookie-banner-h no <html>; escolher limpa o offset', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();

    // Com o banner visível, a CSS var expõe a altura para o FAB do chat se deslocar
    const heightWithBanner = await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--cookie-banner-h')
    );
    expect(heightWithBanner).toMatch(/^\d+px$/);
    expect(parseInt(heightWithBanner, 10)).toBeGreaterThan(0);

    // Após escolher, o offset volta a zero (FAB retorna à posição original).
    // O reset da var acontece no cleanup assíncrono do effect — aguardar o
    // banner fechar antes de ler, como nos demais testes do describe.
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();
    const heightAfterChoice = await page.evaluate(() =>
      document.documentElement.style.getPropertyValue('--cookie-banner-h')
    );
    expect(heightAfterChoice).toBe('0px');
  });

  test('modal bloqueia o fundo e exige uma escolha explícita', async ({ page }) => {
    await page.goto('/');
    const modal = page.locator('#cookie-consent-banner:modal');
    await expect(modal).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
    await page.mouse.click(5, 5);
    await page.keyboard.press('Escape');
    await expect(modal).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('anhanga_cookie_consent'))).toBeNull();
    await modal.getByRole('button', { name: 'Recusar' }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');
  });

  test('política fica acessível antes da escolha e permite gerenciar cookies', async ({ page }) => {
    await page.goto('/politica-privacidade/#cookies');
    const manage = page.getByRole('button', { name: 'Gerenciar cookies' });
    await expect(manage).toBeVisible();
    await expect(page.locator('#cookie-consent-banner')).toHaveCount(0);
    await manage.focus();
    await page.keyboard.press('Enter');
    const modal = page.locator('#cookie-consent-banner:modal');
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: 'Voltar sem alterar' }).press('Enter');
    await expect(manage).toBeFocused();
  });

  test('aceite manual sem recibo reabre o modal após erro e permite tentar novamente', async ({ page }) => {
    await page.route('**/api/consent', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await page.goto('/politica-privacidade/#cookies');
    const manage = page.getByRole('button', { name: 'Gerenciar cookies' });
    await manage.focus();
    await page.keyboard.press('Enter');
    const modal = page.locator('#cookie-consent-banner:modal');
    const ads = modal.getByRole('checkbox', { name: 'Anúncios personalizados' });
    const save = modal.getByRole('button', { name: 'Salvar escolhas' });
    const failed = page.waitForResponse((res) => res.url().endsWith('/api/consent') && res.status() === 503);
    await ads.check();
    await save.press('Enter');
    await failed;
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY)).toBeNull();
    await expect(ads).not.toBeChecked();
    await ads.check();
    await save.press('Enter');
    await waitForRegisteredAdsConsent(page);
    await expect(manage).toBeFocused();
  });

  test('recusa que o servidor não gravou é reenviada na próxima visita', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await waitForRegisteredAdsConsent(page);

    const revokes: Array<{ eventId: string; occurredAt: string }> = [];
    let ledgerDown = true;
    await page.route('**/api/consent', async (route) => {
      const body = route.request().postDataJSON() as { action: string; eventId: string; occurredAt: string };
      if (body.action === 'revoke') revokes.push({ eventId: body.eventId, occurredAt: body.occurredAt });
      if (ledgerDown) await route.fulfill({ status: 503 });
      else await route.fallback();
    });
    const pending = () => page.evaluate(() => localStorage.getItem('anhanga_consent_pending_revoke'));

    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
    await page.getByRole('button', { name: 'Recusar' }).click();
    await expect.poll(() => revokes.length).toBeGreaterThan(0);
    await expect(page.locator('#cookie-consent-banner')).toHaveCount(0);

    ledgerDown = false;
    // Outra rota: revogar já recarrega a página atual, e um reload() disputaria com esse.
    await page.goto('/sobre/');
    await expect.poll(pending).toBeNull();
    expect(new Set(revokes.map((body) => JSON.stringify(body))).size).toBe(1);
    await expect(page.locator('#cookie-consent-banner')).toHaveCount(0);
  });

  test('banner precede o conteúdo das rotas na ordem do DOM (acessibilidade de teclado)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();
    const dialogPrecedesMain = await page.evaluate(() => {
      const dialog = document.querySelector('dialog[aria-label="Preferências de cookies"]');
      const main = document.querySelector('header, main');
      if (!dialog || !main) return false;
      // DOCUMENT_POSITION_FOLLOWING (4): main vem depois do dialog no DOM
      return Boolean(dialog.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(dialogPrecedesMain).toBe(true);
  });

  // --- Link de Política de Privacidade ---

  test('link "Política de Privacidade" aponta para /politica-privacidade/#cookies', async ({ page }) => {
    await page.goto('/');
    const link = page.getByRole('dialog').getByRole('link');
    const href = await link.getAttribute('href');
    // Trailing slash antes da âncora evita o 308 do Cloudflare Pages (auditoria SEO jun/2026)
    expect(href).toBe('/politica-privacidade/#cookies');
  });

  // --- Gerenciar cookies (revogação) ---

  test('"Gerenciar cookies" na footer reabre o banner sem limpar localStorage', async ({ page }) => {
    // Aceitar primeiro
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();

    // Clicar em Gerenciar cookies
    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();

    // Banner deve reaparecer
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();

    // localStorage ainda tem 'marketing' (não foi limpo)
    const value = await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY);
    expect(value).toBe('marketing');
  });

  test('revogação: aceitar → gerenciar → recusar dispara reload', async ({ page }) => {
    // Timeout maior apenas para este teste — envolve um reload completo de página
    test.setTimeout(20000);

    // Aceitar
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();

    // Clicar em Gerenciar cookies
    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();

    // Aguardar banner reaparecer
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();

    // Revogar — aguarda o reload que o listener dispara
    await Promise.all([
      page.waitForEvent('framenavigated'),
      page.getByRole('button', { name: 'Recusar' }).click(),
    ]);

    // Após o reload, localStorage deve ser 'essential'
    const value = await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY);
    expect(value).toBe('essential');

    // Banner não deve reaparecer
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();
  });

  for (const blocked of [false, true]) {
    test(`revogação limpa IDs antes do reload com utm-tracking.js ${blocked ? 'bloqueado' : 'ativo'}`, async ({ page }) => {
      if (blocked) await page.route('**/utm-tracking.js', (route) => route.abort());
      const scriptRequest = blocked
        ? page.waitForEvent('requestfailed', (request) => request.url().endsWith('/utm-tracking.js'))
        : page.waitForEvent('requestfinished', (request) => request.url().endsWith('/utm-tracking.js'));
      await page.goto('/?utm_source=google&gclid=click-id');
      await page.getByRole('button', { name: 'Aceitar' }).click();
      await waitForRegisteredAdsConsent(page);
      await scriptRequest;
      const readClick = () => page.evaluate(() =>
        JSON.parse(sessionStorage.getItem('anhanga_tracking_data') ?? '{}').gclid
      );
      await expect.poll(readClick).toBe('click-id');
      await page.evaluate(() => {
        document.cookie = '_fbp=fb.1.123.456; Path=/';
        document.cookie = '_fbc=fb.1.123.click-id; Path=/';
        window.addEventListener('anhanga:revoke-consent', () => {
          sessionStorage.setItem('revokeSnapshot', JSON.stringify({
            gclid: JSON.parse(sessionStorage.getItem('anhanga_tracking_data') ?? '{}').gclid,
            utm: JSON.parse(sessionStorage.getItem('anhanga_tracking_data') ?? '{}').utm_source,
            cookieHasClick: document.cookie.includes('click-id'),
            meta: /(?:^|; )_fb[cp]=/.test(document.cookie),
            pending: Boolean(window.__anhangaPendingAttribution?.gclid),
            analytics: document.cookie.includes('anhanga_ga_cid='),
          }));
        });
      });
      await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
      // Só os anúncios: "Recusar tudo" também apagaria o identificador analítico.
      await page.getByRole('checkbox', { name: 'Anúncios personalizados' }).uncheck();
      await Promise.all([
        page.waitForEvent('framenavigated'),
        page.getByRole('button', { name: 'Salvar escolhas' }).click(),
      ]);
      expect(await readClick()).toBeUndefined();
      expect(await page.evaluate(() => document.cookie)).not.toMatch(/(?:^|; )_fb[cp]=|click-id/);
      const snapshot = await page.evaluate(() => JSON.parse(sessionStorage.getItem('revokeSnapshot') ?? 'null'));
      expect(snapshot).toEqual({ cookieHasClick: false, meta: false, pending: false, analytics: true });
    });
  }

  // --- Medição de audiência (#1663, #1859) ---

  const OPT_OUT = 'anhanga_analytics_optout=1';
  const readCookies = (page: Page) => page.evaluate(() => document.cookie);

  async function stubAnalyticsOptOut(page: Page): Promise<() => number> {
    let calls = 0;
    await page.route('**/api/analytics-opt-out', async (route) => {
      calls += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    });
    return () => calls;
  }

  test('desligar só a medição no painel persiste, apaga os identificadores e mantém os anúncios', async ({ page }) => {
    const serverCalls = await stubAnalyticsOptOut(page);
    await page.goto('/?utm_source=google');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await waitForRegisteredAdsConsent(page);
    await expect.poll(() => readCookies(page)).toContain('anhanga_ga_cid=');

    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
    const panel = page.getByRole('dialog', { name: 'Preferências de cookies' });
    await expect(panel.getByRole('checkbox', { name: 'Essenciais' })).toBeDisabled();
    await expect(panel.getByRole('checkbox', { name: 'Anúncios personalizados' })).toBeChecked();
    await panel.getByRole('checkbox', { name: 'Medição de audiência' }).uncheck();
    await Promise.all([
      page.waitForEvent('load'),
      panel.getByRole('button', { name: 'Salvar escolhas' }).click(),
    ]);

    await expect.poll(serverCalls).toBeGreaterThan(0);
    // utm-tracking.js roda 1,5 s depois do load; o cid não pode voltar por ele.
    await page.waitForFunction(() => sessionStorage.getItem('anhanga_tracking_data') !== null);
    const cookies = await readCookies(page);
    expect(cookies).toContain(OPT_OUT);
    expect(cookies).not.toContain('anhanga_ga_cid=');
    expect(await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY)).toBe('marketing');

    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
    await expect(panel.getByRole('checkbox', { name: 'Medição de audiência' })).not.toBeChecked();
    await expect(panel.getByRole('checkbox', { name: 'Anúncios personalizados' })).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(panel).not.toBeVisible();
    expect(await readCookies(page)).toContain(OPT_OUT);
  });

  test('primeira visita: "Recusar tudo" nas categorias desliga anúncios e medição', async ({ page }) => {
    await stubAnalyticsOptOut(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Escolher por categoria' }).click();
    await Promise.all([
      page.waitForEvent('load'),
      page.getByRole('button', { name: 'Recusar tudo' }).click(),
    ]);
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).not.toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY)).toBe('essential');
    expect(await readCookies(page)).toContain(OPT_OUT);
  });

  test('voltar sem alterar na primeira visita retorna ao aviso, sem registrar escolha', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Escolher por categoria' }).click();
    await expect(page.getByRole('form', { name: 'Categorias de cookies' })).toBeFocused();
    await page.getByRole('button', { name: 'Voltar sem alterar' }).click();
    await expect(page.getByRole('button', { name: 'Aceitar' })).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), CHOICE_KEY)).toBeNull();
    expect(await readCookies(page)).not.toContain(OPT_OUT);
  });

  test('em produção, o Traks carrega por padrão, para depois da recusa e volta se religado', async ({ page, baseURL }) => {
    test.setTimeout(45000);
    // O gate só injeta o coletor no host de produção: serve o app local sob esse host, sem
    // que nenhuma requisição saia para a internet.
    const origin = 'https://www.anhanga.tur.br';
    await page.context().route(`${origin}/**`, async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) {
        await route.fulfill({ status: 503 });
        return;
      }
      try {
        await route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) });
      } catch {
        // O reload que o painel dispara cancela os pedidos em andamento do documento anterior.
      }
    });
    await stubAnalyticsOptOut(page);
    let traksLoads = 0;
    await page.context().route('https://analytics-collect.anhanga.tur.br/**', async (route) => {
      traksLoads += 1;
      await route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
    });
    const panel = page.getByRole('dialog', { name: 'Preferências de cookies' });
    const measurement = panel.getByRole('checkbox', { name: 'Medição de audiência' });
    const save = async () => {
      await Promise.all([
        page.waitForEvent('load'),
        panel.getByRole('button', { name: 'Salvar escolhas' }).click(),
      ]);
    };

    await page.goto(`${origin}/`);
    await expect.poll(() => traksLoads).toBe(1);
    const otherTab = await page.context().newPage();
    await otherTab.goto(`${origin}/`);
    await expect.poll(() => traksLoads).toBe(2);
    await page.getByRole('button', { name: 'Escolher por categoria' }).click();
    await measurement.uncheck();
    await save();
    await page.goto(`${origin}/sobre/`);
    await expect(page.getByRole('button', { name: 'Gerenciar cookies' })).toBeVisible();
    expect(traksLoads).toBe(2);

    // A outra aba ainda tem o coletor: o próximo link interno precisa abrir um documento novo.
    await otherTab.getByRole('button', { name: 'Recusar', exact: true }).click();
    await expect(otherTab.locator('script[src*="analytics-collect"]')).toHaveCount(1);
    await Promise.all([
      otherTab.waitForEvent('load'),
      otherTab.locator('footer a[href^="/sobre"]').first().click(),
    ]);
    await expect(otherTab.locator('script[src*="analytics-collect"]')).toHaveCount(0);
    expect(traksLoads).toBe(2);

    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
    await measurement.check();
    await save();
    await expect.poll(() => traksLoads).toBe(3);
    expect(await readCookies(page)).not.toContain('anhanga_analytics_optout');
  });

  // --- Ponte de consentimento com o Zaraz ---

  // ID de purpose fake usado só neste stub — index.html nunca deve ver o literal
  // "marketing" chegar em zaraz.consent.set() (achado de produção: o Zaraz só aceita
  // o ID gerado, não o nome). Os testes abaixo verificam contra este ID, não contra
  // "marketing", pra continuar cobrindo a resolução dinâmica de resolveMarketingPurposeId.
  const MARKETING_PURPOSE_ID = 'test-marketing-purpose-id';

  // window.zaraz só existe em produção (script real do Cloudflare); o stub abaixo
  // simula a API real (window.zaraz.consent.set + .purposes) pra capturar a chamada
  // sem depender do zaraz.js de verdade, que não roda no dev server do Playwright.
  async function stubZarazConsent(page: Page): Promise<void> {
    await page.addInitScript((purposeId) => {
      type ConsentPurposes = Record<string, boolean>;
      type TestWindow = Window & {
        zaraz: {
          consent: {
            purposes: Record<string, { name: { en: string; pt: string } }>;
            set: (purposes: ConsentPurposes) => void;
          };
        };
        __zarazConsentCalls: ConsentPurposes[];
      };
      const testWindow = window as unknown as TestWindow;
      testWindow.__zarazConsentCalls = [];
      testWindow.zaraz = {
        consent: {
          // Shape confirmado em produção 02/09/2026: purposes é um objeto por ID com
          // name localizado ({en, pt}) — resolveMarketingPurposeId() em index.html
          // depende disso pra achar o ID a partir do nome "marketing".
          purposes: {
            [purposeId]: { name: { en: 'marketing', pt: 'marketing' } },
          },
          set: (purposes) => testWindow.__zarazConsentCalls.push(purposes),
        },
      };
    }, MARKETING_PURPOSE_ID);
  }

  async function getZarazConsentCalls(page: Page): Promise<Record<string, boolean>[]> {
    return page.evaluate(() => (window as unknown as { __zarazConsentCalls: Record<string, boolean>[] }).__zarazConsentCalls);
  }

  test('carregamento sem escolha prévia já sincroniza marketing:false com o Zaraz', async ({ page }) => {
    // addAnhangaConsentListener invoca o assinante imediatamente no registro, com o
    // estado atual (_consentChoice é null aqui) — cobre visitas cujo consentimento
    // já foi decidido antes desta carga, sem depender de um clique nesta sessão.
    await stubZarazConsent(page);
    await page.goto('/');

    expect(await getZarazConsentCalls(page)).toEqual([{ [MARKETING_PURPOSE_ID]: false }]);
  });

  test('aceitar propaga a purpose marketing pro Zaraz', async ({ page }) => {
    await stubZarazConsent(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await expect.poll(() => getZarazConsentCalls(page)).toEqual([
      { [MARKETING_PURPOSE_ID]: false },
      { [MARKETING_PURPOSE_ID]: true },
    ]);
  });

  test('revogar (aceitar → gerenciar → recusar) resulta em marketing:false pro Zaraz após o reload', async ({ page }) => {
    // O listener de revogação só dispara quando a escolha anterior era 'marketing'
    // (lib/consent.ts) — "Recusar" na primeira visita não emite nenhum evento, então
    // este teste precisa passar por aceitar primeiro. A leitura acontece depois do
    // reload (não antes) pra evitar competir com a navegação: o addInitScript reroda
    // na página recarregada e a sincronização inicial já reflete 'essential' salvo no
    // localStorage, que é o estado que realmente importa provar.
    test.setTimeout(20000);
    await stubZarazConsent(page);

    await page.goto('/');
    await page.getByRole('button', { name: 'Aceitar' }).click();
    await page.getByRole('button', { name: 'Gerenciar cookies' }).click();
    await expect(page.getByRole('dialog', { name: 'Preferências de cookies' })).toBeVisible();

    await Promise.all([
      page.waitForEvent('framenavigated'),
      page.getByRole('button', { name: 'Recusar' }).click(),
    ]);

    // framenavigated dispara no commit da navegação, antes do <script> síncrono do
    // index.html (que faz a sincronização inicial pós-reload) necessariamente ter
    // rodado — sem esperar por isso, a leitura abaixo pode competir com esse script
    // e ler o array vazio de forma intermitente (achado de review).
    await page.waitForFunction(() => {
      const testWindow = window as unknown as { __zarazConsentCalls?: Record<string, boolean>[] };
      return Boolean(testWindow.__zarazConsentCalls && testWindow.__zarazConsentCalls.length > 0);
    });

    expect(await getZarazConsentCalls(page)).toEqual([{ [MARKETING_PURPOSE_ID]: false }]);
  });
});
