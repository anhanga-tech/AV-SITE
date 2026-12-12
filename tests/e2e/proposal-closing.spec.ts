import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fromInfotravelNormalized } from '../../lib/proposal-infotravel';
import { renderProposalContent } from '../../lib/proposal-template';

const quotation = JSON.parse(readFileSync('tests/fixtures/proposta-infotravel-normalizado.json', 'utf8'));
const content = fromInfotravelNormalized(quotation, { firstName: 'Ana' });
const body = renderProposalContent(content, { expiresAt: Date.UTC(2027, 1, 4, 15) });

for (const colorScheme of ['light', 'dark'] as const) {
    test(`proposal closing actions in ${colorScheme} mode`, async ({ page }, testInfo) => {
        await page.emulateMedia({ colorScheme, reducedMotion: 'no-preference' });
        await page.route('**/proposta/teste', (route) => route.fulfill({
            contentType: 'text/html; charset=utf-8',
            headers: { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'" },
            body,
        }));
        await page.goto('/proposta/teste');
        await page.evaluate(() => document.fonts.ready);
        const bar = page.locator('.bar');
        const link = bar.locator('a');
        const checkHidden = async () => {
            await expect(bar).toBeHidden();
            await expect(bar.getByRole('link')).toHaveCount(0);
            await link.evaluate((element) => element.focus());
            await expect(link).not.toBeFocused();
        };
        await checkHidden();
        const first = page.locator('.voucher .price');
        await first.scrollIntoViewIfNeeded();
        await checkHidden();
        // The last pixels of the first price must still suppress the fixed bar.
        await first.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().bottom - 8));
        await checkHidden();
        await page.evaluate(() => window.scrollBy(0, 18));
        const supported = await page.evaluate(() => matchMedia('(max-width:39.99rem)').matches
            && CSS.supports('timeline-scope:--start,--finish') && CSS.supports('view-timeline:--start')
            && CSS.supports('animation-range:exit 0% exit 100%') && CSS.supports('animation-timeline:--start'));
        if (supported) {
            await expect(bar).toBeVisible();
            await expect(link).toHaveAttribute('href', await first.locator('a').getAttribute('href') ?? '');
        } else {
            await checkHidden();
        }
        await page.locator('.perks').evaluate((element) => element.scrollIntoView());
        await expect(page.locator('body')).toHaveCSS('color-scheme', 'light dark');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath('comodidades.png') });
        const last = page.locator('.price--end');
        await last.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - innerHeight - 8));
        if (supported) await expect(bar).toBeVisible();
        await page.evaluate(() => window.scrollBy(0, 16));
        await checkHidden();
        await last.evaluate((element) => element.scrollIntoView({ block: 'end' }));
        await checkHidden();
        await page.screenshot({ path: testInfo.outputPath('fechamento.png') });
        await page.locator('footer').scrollIntoViewIfNeeded();
        await checkHidden();
        await page.locator('#voos').evaluate((element) => element.scrollIntoView());
        if (supported) await expect(bar).toBeVisible();
        await page.setViewportSize({ width: 320, height: 568 });
        await page.locator('#voos').evaluate((element) => element.scrollIntoView());
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await checkHidden();
    });
}
