import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { handleProposalFormRequest, type ProposalFormDeps } from '../../lib/proposal-form-page';
import { createFakeProposalRedis } from '../helpers/fake-proposal-redis';

// The Vite server has no Pages Functions, so the real handler runs on a local
// server: the browser itself sends the form, the Origin and the pressed button.
const LINK = 'https://premium.infotravel.com.br/orcamento-web/pt/link?token='
    + Buffer.from(`RCA | 7654321 | ${'0'.repeat(32)}`).toString('base64');
const AEREO = readFileSync('tests/fixtures/cotacao-aerea.json', 'utf8');
const ENV = {
    ACCESS_TEAM_DOMAIN: 'https://team.example',
    PROPOSAL_FORM_ACCESS_AUD: 'form-aud',
    PROPOSAL_PREVIEW_SECRET: 'test-proposal-preview-secret',
    PROPOSAL_PAGES_ENABLED: 'true',
};
const deps: ProposalFormDeps = {
    redis: createFakeProposalRedis({ now: Date.now() }).redis,
    checkAccess: async () => 'allowed',
    odoo: {
        getConfig: () => ({ url: 'https://odoo.example', db: 'db', login: 'login', apiKey: 'key' }),
        openSession: async () => ({ postLeadNote: async () => {} }),
    },
    infotravel: {
        fetch: (async (input: RequestInfo | URL) => new Response(readFileSync(
            `tests/fixtures/infotravel-raw-${String(input).includes('main.getBooking') ? 'booking' : 'hotel'}.json`,
        ))) as typeof fetch,
    },
};

let server: Server;
let formUrl: string;
const saved = Object.fromEntries(Object.keys(ENV).map((name) => [name, process.env[name]]));

test.beforeAll(async () => {
    Object.assign(process.env, ENV);
    server = createServer((incoming, outgoing) => {
        // Fonts and the favicon never reach the handler, or they would use up its rate limit.
        if (incoming.url !== '/interno/propostas') {
            outgoing.writeHead(404).end();
            return;
        }
        const chunks: Buffer[] = [];
        incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
        incoming.on('end', () => {
            const headers = new Headers();
            for (const [name, value] of Object.entries(incoming.headers)) headers.set(name, String(value));
            void handleProposalFormRequest(new Request(`http://${incoming.headers.host}${incoming.url}`, {
                method: incoming.method,
                headers,
                body: incoming.method === 'POST' ? Buffer.concat(chunks) : undefined,
            }), deps).then(async (response) => {
                outgoing.writeHead(response.status, Object.fromEntries(response.headers));
                outgoing.end(await response.text());
            });
        });
    });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    formUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/interno/propostas`;
});

test.afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    }
});

const operatorForm = (page: Page) => page.locator('form').filter({ has: page.getByLabel('Link do orçamento') });

test('the team names the items and creates an operator proposal', async ({ page }) => {
    await page.goto(formUrl);
    const form = operatorForm(page);
    await form.getByLabel('Link do orçamento').fill(LINK);
    await form.getByLabel('Número do lead').fill('12');

    await form.getByRole('button', { name: 'Ver nomes' }).click();
    await expect(page.getByRole('status')).toContainText('Nada foi criado ainda');
    await expect(form.getByLabel('Nomes dos itens')).toHaveValue(/=$/m);
    await expect(form.getByLabel('Link do orçamento')).toHaveValue(LINK);

    await form.getByRole('button', { name: 'Criar link' }).click();
    await expect(page.getByRole('heading', { name: 'Proposta criada' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Conferir a prévia' })).toHaveAttribute('href', /\?previa=/);

    // The browser repeats the POST when the result page is reloaded.
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('nada novo foi criado');
});

test('an incomplete air quotation can be fixed and sent again', async ({ page }) => {
    await page.goto(formUrl);
    const form = page.locator('form').filter({ has: page.getByLabel('JSON da cotação') });
    await form.getByLabel('JSON da cotação').fill(AEREO.slice(0, 40));
    await form.getByLabel('Opção escolhida').fill('1');
    await form.getByLabel('Número do lead').fill('12');
    await form.getByRole('button', { name: 'Criar link' }).click();
    await expect(page.getByRole('alert')).toContainText('JSON da cotação está incompleto');
    await expect(form.getByLabel('Número do lead')).toHaveValue('12');

    await form.getByLabel('JSON da cotação').fill(AEREO);
    await form.getByRole('button', { name: 'Criar link' }).click();
    await expect(page.getByRole('heading', { name: 'Proposta criada' })).toBeVisible();
});
