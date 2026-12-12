import {
    classifyN8nSubmitError,
    type ClassifyN8nErrorOptions,
    type N8nErrorClassification,
} from '../lib/n8n-submit-handler';
import { createOdooSubmitHandler } from '../lib/odoo-submit-handler';
import { validatePayload } from '../lib/lead-validation';
import { leadInputFromSubmitLead } from '../lib/odoo-lead-mapping';

const ODOO_ERROR_PATTERN = /^ODOO_ERROR:(\d+):(.*)$/s;

const LEAD_ERROR_OPTIONS: ClassifyN8nErrorOptions = {
    webhookCode: 'ODOO_ERROR',
    webhookError: 'Erro ao enviar lead.',
    internalError: 'Erro interno ao processar envio do lead.',
    mapStatus: (upstreamStatus) => (Number.isFinite(upstreamStatus) && upstreamStatus >= 400 ? upstreamStatus : 502),
    errorPattern: ODOO_ERROR_PATTERN,
};

export function classifySubmitLeadError(error: unknown): N8nErrorClassification {
    return classifyN8nSubmitError(error, LEAD_ERROR_OPTIONS);
}

export default createOdooSubmitHandler({
    leadCreatedForm: 'submit-lead',
    logScope: 'SUBMIT_LEAD',
    config: {
        missingStatus: 500,
        missingError: 'Integração de lead indisponível no momento.',
    },
    rateLimit: {
        windowMs: 60 * 1000,
        max: 5,
        keyPrefix: 'ratelimit:submit-lead',
        exceededError: 'Muitas tentativas. Tente novamente em breve.',
    },
    parse: { invalidJsonError: 'JSON inválido no corpo da requisição.' },
    methodNotAllowedError: 'Method not allowed',
    validate: (rawBody) => {
        const validation = validatePayload(rawBody);
        if (validation.valid === false) {
            return { ok: false, error: validation.error };
        }
        return { ok: true, data: validation.data };
    },
    buildInput: leadInputFromSubmitLead,
    success: { status: 201, message: 'Enviado com sucesso' },
    error: LEAD_ERROR_OPTIONS,
    onValidated: (data) => ({
        hasBantSummary: Boolean(data.bantSummary),
        extraTrackingKeys: Object.keys(data.tracking?.extras ?? {}).length,
        hasClickIds: Boolean(
            data.tracking?.gclid
            || data.tracking?.fbclid
            || data.tracking?.msclkid
            || data.tracking?.ttclid
            || data.tracking?.wbraid
            || data.tracking?.gbraid,
        ),
    }),
});
