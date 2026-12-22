import { expect, test, type Page } from '@playwright/test';

/**
 * Drives the quiz from the hero through the result screen, then verifies the
 * WhatsApp upgrade step actually submits the captured phone number (regression
 * for the discarded-phone bug) and meets the success-state a11y contract.
 */

async function answerSingle(page: Page, name: RegExp) {
    const option = page.getByRole('button', { name });
    await expect(option).toBeVisible();
    await option.click();
}

async function completeQuiz(page: Page) {
    await page.goto('/quiz');

    await page.getByRole('button', { name: /bora começar/i }).click();

    // Q1 (destino) — múltipla escolha, exige "Próxima".
    await page.getByRole('button', { name: /Europa/ }).click();
    await page.getByRole('button', { name: /Próxima/ }).click();

    // Q2–Q6 — escolha única, avançam sozinhas.
    await answerSingle(page, /Aventura & autenticidade/);
    await answerSingle(page, /Só eu/);
    await answerSingle(page, /Multidão/);
    await answerSingle(page, /Dinheiro\./);
    await answerSingle(page, /Semi-planejado/);

    // Tela de lead.
    await expect(page.locator('#quiz-nome')).toBeVisible();
    await page.locator('#quiz-nome').fill('Maria');
    await page.locator('#quiz-email').fill('maria@example.com');
    await page.getByRole('button', { name: /revelar meu perfil/i }).click();
}

test.describe('Quiz — captura de WhatsApp no resultado', () => {
    test('envia o telefone digitado e move o foco para o CTA principal', async ({ page }) => {
        const quizBodies: Array<Record<string, unknown>> = [];

        await page.route('**/api/submit-quiz', async route => {
            quizBodies.push(JSON.parse(route.request().postData() || '{}') as Record<string, unknown>);
            // Um 200 sem confirmação não deve ocultar o campo nem anunciar sucesso.
            if (quizBodies.filter(body => body.whatsapp).length === 1) {
                await route.fulfill({ status: 200, json: { ok: false } });
                return;
            }
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ ok: true, requestId: 'req-quiz-e2e', message: 'ok' }),
            });
        });

        await completeQuiz(page);

        // Tela de resultado — passo de WhatsApp.
        const phoneInput = page.getByLabel(/número de whatsapp/i);
        await expect(phoneInput).toBeVisible();
        await phoneInput.fill('55999990000');
        await expect(phoneInput).toHaveValue('(55) 99999-0000');
        await phoneInput.fill('+55 55 99999-0000');
        await page.getByRole('button', { name: /^Enviar$/ }).click();

        await expect(page.getByRole('alert').filter({ hasText: 'confirmar o envio' })).toBeVisible();
        await expect(phoneInput).toHaveValue('+55 55 99999-0000');
        await page.getByRole('button', { name: /^Enviar$/ }).click();

        // O lead já foi enviado no reveal; o segundo envio carrega o whatsapp.
        await expect
            .poll(() => quizBodies.filter(b => b.whatsapp).map(b => b.whatsapp))
            .toEqual(['+5555999990000', '+5555999990000']);

        // A11y: anúncio role="status" e foco no CTA seguinte.
        const doneCta = page.getByRole('link', { name: /montar minha viagem/i });
        await expect(page.getByRole('status')).toBeVisible();
        await expect(doneCta).toBeFocused();
    });

    test('200 com HTML mostra falha e o reenvio com telefone conta a conversão uma única vez', async ({ page }) => {
        const quizBodies: Array<Record<string, unknown>> = [];
        await page.route('**/api/submit-quiz', async route => {
            quizBodies.push(JSON.parse(route.request().postData() || '{}') as Record<string, unknown>);
            await route.fulfill(quizBodies.length === 1
                ? { status: 200, contentType: 'text/html', body: '<!doctype html><title>Anhangá</title>' }
                : { status: 200, json: { ok: true, requestId: 'req-quiz-retry', message: 'ok' } });
        });
        const countEvents = (event: string) => page.evaluate(
            (name) => ((window as unknown as { dataLayer?: Array<{ event?: string }> }).dataLayer ?? [])
                .filter((entry) => entry.event === name).length,
            event,
        );

        await completeQuiz(page);

        const failure = page.getByText(/algo deu errado ao salvar seus dados/i);
        await expect(failure).toBeVisible();
        expect(await countEvents('quiz_lead')).toBe(0);

        await page.getByLabel(/número de whatsapp/i).fill('11999999999');
        await page.getByRole('button', { name: /^Enviar$/ }).click();

        await expect(failure).toBeHidden();
        expect(quizBodies).toHaveLength(2);
        expect(quizBodies[1]).toMatchObject({ firstName: 'Maria', email: 'maria@example.com' });
        expect(await countEvents('quiz_lead')).toBe(1);
    });
});
