import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveSourceMedium,
    buildPartnerFields,
    buildLeadFields,
    leadInputFromSubmitLead,
    leadInputFromSubmitContact,
    leadInputFromSubmitQuiz,
    leadInputFromSubmitWaitlist,
    LEAD_TAG_ID,
    type OdooLeadInput,
} from '../lib/odoo-lead-mapping.ts';
import { REGION_TAG } from '../lib/destination-region.ts';
import type { LeadUtms } from '../types/leadCapture.ts';

const EMPTY_UTMS: LeadUtms = { utm_source: null, utm_medium: null, utm_campaign: null, utm_term: null, utm_content: null };

function utms(over: Partial<LeadUtms>): LeadUtms {
    return { ...EMPTY_UTMS, ...over };
}

// --- resolveSourceMedium -----------------------------------------------------

test('resolveSourceMedium — referral signal → Indicação/indicacao (8/6)', () => {
    assert.deepEqual(resolveSourceMedium(EMPTY_UTMS, 'referral'), { source_id: 8, medium_id: 6 });
});

test('resolveSourceMedium — google + cpc → Google Ads/cpc (17/7)', () => {
    assert.deepEqual(resolveSourceMedium(utms({ utm_source: 'google', utm_medium: 'cpc' }), null), { source_id: 17, medium_id: 7 });
});

test('resolveSourceMedium — instagram + paid → Meta Ads/cpc (18/7)', () => {
    assert.deepEqual(resolveSourceMedium(utms({ utm_source: 'instagram', utm_medium: 'paid' }), null), { source_id: 18, medium_id: 7 });
});

test('resolveSourceMedium — quiz signal (no paid utm) → Quiz/organic (16/8)', () => {
    assert.deepEqual(resolveSourceMedium(EMPTY_UTMS, 'quiz'), { source_id: 16, medium_id: 8 });
});

test('resolveSourceMedium — paid utm beats quiz signal (table order)', () => {
    assert.deepEqual(resolveSourceMedium(utms({ utm_source: 'google', utm_medium: 'cpc' }), 'quiz'), { source_id: 17, medium_id: 7 });
});

test('resolveSourceMedium — whatsapp signal → WhatsApp/organic (19/8)', () => {
    assert.deepEqual(resolveSourceMedium(EMPTY_UTMS, 'whatsapp'), { source_id: 19, medium_id: 8 });
});

test('resolveSourceMedium — utm_medium=organic → Site/organic (15/8)', () => {
    assert.deepEqual(resolveSourceMedium(utms({ utm_source: 'google', utm_medium: 'organic' }), null), { source_id: 15, medium_id: 8 });
});

test('resolveSourceMedium — landing de buscador sem UTM → Site/organic (15/8)', () => {
    assert.deepEqual(resolveSourceMedium(EMPTY_UTMS, null, 'organic_search'), { source_id: 15, medium_id: 8 });
});

test('resolveSourceMedium — origem desconhecida (direto, sem UTM) → Site sem meio, nunca orgânico', () => {
    assert.deepEqual(resolveSourceMedium(EMPTY_UTMS, null), { source_id: 15 });
    assert.deepEqual(resolveSourceMedium(EMPTY_UTMS, null, 'unknown'), { source_id: 15 });
});

test('resolveSourceMedium — UTM fora da tabela (auditoria/teste) → Site sem meio, não orgânico', () => {
    assert.deepEqual(resolveSourceMedium(utms({ utm_source: 'auditoria', utm_medium: 'teste' }), null), { source_id: 15 });
    // Campanha explícita vence um landing de buscador.
    assert.deepEqual(resolveSourceMedium(utms({ utm_source: 'auditoria', utm_medium: 'teste' }), null, 'organic_search'), { source_id: 15 });
});

// --- buildPartnerFields ------------------------------------------------------

function baseInput(over: Partial<OdooLeadInput>): OdooLeadInput {
    return {
        formType: 'lead',
        createsLead: true,
        firstName: 'Ana',
        lastName: 'Silva',
        email: 'ana@example.com',
        phone: '+5511999990000',
        marketingOptIn: false,
        utms: EMPTY_UTMS,
        originSignal: null,
        ...over,
    };
}

test('buildPartnerFields — maps name/email/phone, omits consent when not opted in', () => {
    const fields = buildPartnerFields(baseInput({}));
    assert.equal(fields.name, 'Ana Silva');
    assert.equal(fields.email, 'ana@example.com');
    assert.equal(fields.phone, '+5511999990000');
    assert.equal('x_lgpd_consent' in fields, false);
    assert.equal('x_perfil_do_viajante' in fields, false);
});

test('buildPartnerFields — writes x_lgpd_consent only when opted in', () => {
    const fields = buildPartnerFields(baseInput({ marketingOptIn: true }));
    assert.equal(fields.x_lgpd_consent, true);
});

test('buildPartnerFields — maps a recognized quiz profileKey to x_perfil_do_viajante', () => {
    const fields = buildPartnerFields(baseInput({ profileKey: 'nomade-de-alma' }));
    assert.equal(fields.x_perfil_do_viajante, 'nomade-de-alma');
});

test('buildPartnerFields — ignores an unrecognized profileKey', () => {
    const fields = buildPartnerFields(baseInput({ profileKey: 'not-a-real-profile' }));
    assert.equal('x_perfil_do_viajante' in fields, false);
});

test('buildPartnerFields — emite category_id com Lead + comandos (4, id) por destino', () => {
    const fields = buildPartnerFields(
        baseInput({ destinationTagIds: [REGION_TAG.americaNorte, REGION_TAG.caribe] }),
    );
    assert.deepEqual(fields.category_id, [[4, LEAD_TAG_ID], [4, 6], [4, 10]]);
});

test('buildPartnerFields — sempre inclui a tag Lead mesmo sem destino', () => {
    assert.deepEqual(buildPartnerFields(baseInput({ destinationTagIds: [] })).category_id, [[4, LEAD_TAG_ID]]);
    assert.deepEqual(buildPartnerFields(baseInput({})).category_id, [[4, LEAD_TAG_ID]]);
});

test('buildPartnerFields — NPS não recebe a tag Lead (respondente já é cliente)', () => {
    assert.equal('category_id' in buildPartnerFields(baseInput({ formType: 'nps', destinationTagIds: [] })), false);
    assert.equal('category_id' in buildPartnerFields(baseInput({ formType: 'nps' })), false);
});

// --- buildLeadFields ---------------------------------------------------------

test('buildLeadFields — opportunity shape with partner_id and resolved source/medium', () => {
    const fields = buildLeadFields(
        baseInput({ destination: 'Orlando', utms: utms({ utm_source: 'google', utm_medium: 'cpc' }), bantSummary: 'Need: X' }),
        101,
    );
    assert.equal(fields.name, 'Lead Site — Ana Silva (Orlando)');
    assert.equal(fields.type, 'opportunity');
    assert.equal(fields.stage_id, 1);
    assert.equal(fields.team_id, 1);
    assert.equal(fields.partner_id, 101);
    assert.equal(fields.contact_name, 'Ana Silva');
    assert.equal(fields.email_from, 'ana@example.com');
    assert.equal(fields.source_id, 17);
    assert.equal(fields.medium_id, 7);
    assert.match(String(fields.description), /<li>BANT: Need: X<\/li>/);
    assert.match(String(fields.description), /<li>Destino: Orlando<\/li>/);
});

test('buildLeadFields — origem e meio fora da tabela ficam na descrição e sem medium_id', () => {
    const fields = buildLeadFields(baseInput({ utms: utms({ utm_source: 'auditoria', utm_medium: 'teste', utm_campaign: 'c1' }) }), 7);
    assert.equal(fields.source_id, 15);
    assert.equal('medium_id' in fields, false);
    assert.match(String(fields.description), /<li>utm_source: auditoria<\/li>/);
    assert.match(String(fields.description), /<li>utm_medium: teste<\/li>/);
});

test('buildLeadFields — sem atribuição nenhuma não marca orgânico', () => {
    const fields = buildLeadFields(baseInput({ utms: EMPTY_UTMS }), 7);
    assert.equal(fields.source_id, 15);
    assert.equal('medium_id' in fields, false);
});

test('buildLeadFields — landing de buscador (tracking.extras) mantém orgânico', () => {
    const fields = buildLeadFields(
        baseInput({ utms: EMPTY_UTMS, tracking: { ...EMPTY_UTMS, extras: { landing_channel: 'organic_search' } } }),
        7,
    );
    assert.equal(fields.medium_id, 8);
});

test('buildLeadFields — grava destination no campo estruturado x_destino', () => {
    const fields = buildLeadFields(baseInput({ destination: 'Orlando' }), 5);
    assert.equal(fields.x_destino, 'Orlando');
});

test('buildLeadFields — omite x_destino quando não há destino', () => {
    const fields = buildLeadFields(baseInput({}), 5);
    assert.equal('x_destino' in fields, false);
});

test('buildLeadFields — não duplica utm_campaign na descrição (vira campaign_id a montante)', () => {
    const fields = buildLeadFields(
        baseInput({ bantSummary: 'Need: X', utms: utms({ utm_campaign: 'verao2026' }) }),
        5,
    );
    assert.doesNotMatch(String(fields.description), /utm_campaign/);
});

test('buildLeadFields — inclui Origem (CTA) na descrição quando presente', () => {
    const fields = buildLeadFields(baseInput({ ctaSource: 'blog-sidebar' }), 5);
    assert.match(String(fields.description), /<li>Origem \(CTA\): blog-sidebar<\/li>/);
});

test('buildLeadFields — omite Origem (CTA) quando ausente', () => {
    const fields = buildLeadFields(baseInput({ bantSummary: 'Need: X' }), 5);
    assert.doesNotMatch(String(fields.description), /Origem \(CTA\)/);
});

test('buildLeadFields — maps empresa/cargo and referred when present', () => {
    const fields = buildLeadFields(baseInput({ empresa: 'ACME', cargo: 'CTO', referred: 'João' }), 5);
    assert.equal(fields.partner_name, 'ACME');
    assert.equal(fields.function, 'CTO');
    assert.equal(fields.referred, 'João');
});

test('buildLeadFields — writes the idempotency key to the description when provided (issue #1136)', () => {
    const fields = buildLeadFields(baseInput({}), 5, 'evt-abc-123');
    assert.match(String(fields.description), /<li>idempotency_key: evt-abc-123<\/li>/);
});

test('buildLeadFields — omits the idempotency_key line when no key is provided', () => {
    const fields = buildLeadFields(baseInput({ bantSummary: 'Need: X' }), 5);
    assert.doesNotMatch(String(fields.description), /idempotency_key/);
});

// --- buildLeadFields — conversion tracking fields (ODOO_CONVERSION_FIELDS_ENABLED) ---

const FULL_TRACKING = {
    utm_source: null,
    utm_medium: null,
    utm_campaign: null,
    utm_term: null,
    utm_content: null,
    gclid: 'gclid-abc',
    fbclid: 'fbclid-abc',
    fbc: 'fb.1.111.fbclid-abc',
    fbp: 'fb.1.111.222',
    cid: 'ga-client-1',
    sid: 'ga-session-1',
};

test('buildLeadFields — flag off (default) omits structured tracking fields', () => {
    const fields = buildLeadFields(baseInput({ tracking: FULL_TRACKING }), 5, 'k');
    for (const key of ['x_gclid', 'x_fbclid', 'x_fbc', 'x_fbp', 'x_ga_client_id', 'x_ga_session_id']) {
        assert.equal(key in fields, false, `${key} should not be present when flag is off`);
    }
});

test('buildLeadFields — flag on writes structured tracking fields from input.tracking', () => {
    const fields = buildLeadFields(baseInput({ tracking: FULL_TRACKING }), 5, 'k', { includeConversionFields: true });
    assert.equal(fields.x_gclid, 'gclid-abc');
    assert.equal(fields.x_fbclid, 'fbclid-abc');
    assert.equal(fields.x_fbc, 'fb.1.111.fbclid-abc');
    assert.equal(fields.x_fbp, 'fb.1.111.222');
    assert.equal(fields.x_ga_client_id, 'ga-client-1');
    assert.equal(fields.x_ga_session_id, 'ga-session-1');
});

test('buildLeadFields — flag on omits fields absent from input.tracking', () => {
    const fields = buildLeadFields(baseInput({ tracking: { ...FULL_TRACKING, gclid: undefined, fbclid: undefined } }), 5, 'k', {
        includeConversionFields: true,
    });
    assert.equal('x_gclid' in fields, false);
    assert.equal('x_fbclid' in fields, false);
    assert.equal(fields.x_fbc, 'fb.1.111.fbclid-abc');
});

test('buildLeadFields — flag on still writes the human-readable description lines (no regression)', () => {
    const fields = buildLeadFields(baseInput({ tracking: FULL_TRACKING }), 5, 'k', { includeConversionFields: true });
    assert.match(String(fields.description), /<li>gclid: gclid-abc<\/li>/);
    assert.match(String(fields.description), /<li>fbclid: fbclid-abc<\/li>/);
});

// --- per-form adapters -------------------------------------------------------

test('leadInputFromSubmitLead — creates a lead, maps marketingOptIn', () => {
    const input = leadInputFromSubmitLead({
        firstName: 'Ana', lastName: 'Silva', email: 'ana@example.com', whatsapp: '+5511999990000',
        bantSummary: 'Need: X', destination: 'Orlando', marketingOptIn: true,
        utms: EMPTY_UTMS, tracking: undefined,
    } as never);
    assert.equal(input.createsLead, true);
    assert.equal(input.marketingOptIn, true);
    assert.equal(input.destination, 'Orlando');
    assert.deepEqual(input.destinationTagIds, [REGION_TAG.americaNorte]);
});

test('leadInputFromSubmitLead — carries empresa/cargo into Odoo lead input', () => {
    const input = leadInputFromSubmitLead({
        firstName: 'Ana', lastName: 'Silva', email: 'ana@example.com', whatsapp: '+5511999990000',
        bantSummary: 'Lead corporativo', destination: 'Corporativo', marketingOptIn: true,
        empresa: 'Acme Viagens', cargo: 'Diretora de Pessoas',
        utms: EMPTY_UTMS, tracking: undefined,
    } as never);
    assert.equal(input.empresa, 'Acme Viagens');
    assert.equal(input.cargo, 'Diretora de Pessoas');
});

test('leadInputFromSubmitLead — referred lead uses referral origin signal', () => {
    const input = leadInputFromSubmitLead({
        firstName: 'Ana', lastName: 'Silva', email: 'ana@example.com', whatsapp: '+5511999990000',
        bantSummary: 'Lead indicado', destination: 'Orlando', marketingOptIn: true,
        referred: 'Maria Silva',
        utms: EMPTY_UTMS, tracking: undefined,
    } as never);
    assert.equal(input.referred, 'Maria Silva');
    assert.equal(input.originSignal, 'referral');
});

test('leadInputFromSubmitLead — blank referred is ignored', () => {
    const input = leadInputFromSubmitLead({
        firstName: 'Ana', lastName: 'Silva', email: 'ana@example.com', whatsapp: '+5511999990000',
        bantSummary: 'Lead comum', destination: 'Orlando', marketingOptIn: true,
        referred: '   ',
        utms: EMPTY_UTMS, tracking: undefined,
    } as never);
    assert.equal(input.referred, null);
    assert.equal(input.originSignal, null);
});

test('leadInputFromSubmitLead — destino livre não reconhecido não gera tag (fallback)', () => {
    const input = leadInputFromSubmitLead({
        firstName: 'Ana', lastName: 'Silva', email: 'ana@example.com', whatsapp: '+5511999990000',
        bantSummary: 'Need: X', destination: 'Marte', marketingOptIn: true,
        utms: EMPTY_UTMS, tracking: undefined,
    } as never);
    assert.deepEqual(input.destinationTagIds, []);
});

test('leadInputFromSubmitContact — creates a lead, emailOptIn → marketingOptIn', () => {
    const input = leadInputFromSubmitContact({
        firstName: 'Ana', whatsapp: '+5511999990000', emailOptIn: true,
        utms: EMPTY_UTMS,
    } as never);
    assert.equal(input.createsLead, true);
    assert.equal(input.marketingOptIn, true);
});

test('leadInputFromSubmitContact — carries the CTA source through to ctaSource', () => {
    const input = leadInputFromSubmitContact({
        firstName: 'Ana', whatsapp: '+5511999990000', emailOptIn: false,
        source: 'blog-sidebar', utms: EMPTY_UTMS,
    } as never);
    assert.equal(input.ctaSource, 'blog-sidebar');
});

test('leadInputFromSubmitContact — missing source maps to null', () => {
    const input = leadInputFromSubmitContact({
        firstName: 'Ana', whatsapp: '+5511999990000', emailOptIn: false,
        utms: EMPTY_UTMS,
    } as never);
    assert.equal(input.ctaSource, null);
});

test('leadInputFromSubmitQuiz — partner only (no lead), carries profileKey + quiz signal', () => {
    const input = leadInputFromSubmitQuiz({
        firstName: 'Ana', lastName: 'Silva', email: 'ana@example.com',
        profileKey: 'escapista', profileName: 'Escapista', bantSummary: 'Quiz', sourcePage: '/quiz',
        destinos: ['europa', 'asia'], newsletterOptIn: true, utms: EMPTY_UTMS,
    } as never);
    assert.equal(input.createsLead, false);
    assert.equal(input.profileKey, 'escapista');
    assert.equal(input.originSignal, 'quiz');
    assert.equal(input.marketingOptIn, true);
    assert.deepEqual(input.destinationTagIds, [REGION_TAG.europa, REGION_TAG.asia]);
    assert.match(String(input.contextNote), /Destinos: europa, asia/);
});

test('leadInputFromSubmitWaitlist — partner only, splits name, emailOptIn → marketingOptIn', () => {
    const input = leadInputFromSubmitWaitlist({
        name: 'Ana Maria Silva', email: 'ana@example.com', sourcePage: '/lollapalooza',
        emailOptIn: true, utms: EMPTY_UTMS,
    } as never);
    assert.equal(input.createsLead, false);
    assert.equal(input.firstName, 'Ana');
    assert.equal(input.lastName, 'Maria Silva');
    assert.equal(input.marketingOptIn, true);
});

test('receipt is an opt-in field and never includes the subject key', () => {
    const input = baseInput({ attributionConsent: { eventId: 'ads_example', subjectKey: 'anon:private' } });
    const opts = { includeConversionFields: true, includeAdsReceipt: true };
    assert.equal(buildLeadFields(input, 5, 'k', { includeConversionFields: true }).x_ads_receipt, undefined);
    const fields = buildLeadFields(input, 5, 'k', opts);
    assert.equal(fields.x_ads_receipt, 'ads_example');
    assert.doesNotMatch(JSON.stringify(fields), /anon:private/);
});
