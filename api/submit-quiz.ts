import {
    classifySubmitError,
    type ClassifySubmitErrorOptions,
    type SubmitErrorClassification,
} from '../lib/submit-handler';
import { createOdooSubmitHandler } from '../lib/odoo-submit-handler';
import { leadInputFromSubmitQuiz } from '../lib/odoo-lead-mapping';
import { validateQuizPayload } from '../lib/quiz-logic';

const ODOO_ERROR_PATTERN = /^ODOO_ERROR:(\d+):(.*)$/s;

const QUIZ_ERROR_OPTIONS: ClassifySubmitErrorOptions = {
    upstreamCode: 'ODOO_ERROR',
    upstreamError: 'Erro ao processar quiz.',
    internalError: 'Erro interno ao processar o quiz.',
    mapStatus: (upstreamStatus) => (upstreamStatus >= 400 && upstreamStatus < 600 ? upstreamStatus : 502),
    errorPattern: ODOO_ERROR_PATTERN,
};

export function classifySubmitQuizError(error: unknown): SubmitErrorClassification {
    return classifySubmitError(error, QUIZ_ERROR_OPTIONS);
}

export default createOdooSubmitHandler({
    logScope: 'SUBMIT_QUIZ',
    config: {
        missingStatus: 503,
        missingError: 'Serviço de quiz temporariamente indisponível.',
    },
    rateLimit: {
        windowMs: 60 * 1000,
        max: 5,
        keyPrefix: 'ratelimit:submit-quiz',
        exceededError: 'Muitas tentativas. Aguarde um momento.',
        includeRetryAfterInBody: true,
    },
    parse: { invalidJsonError: 'Corpo da requisição inválido.' },
    methodNotAllowedError: 'Método não permitido.',
    validate: (rawBody) => {
        const validation = validateQuizPayload(rawBody);
        if (validation.valid === false) {
            return { ok: false, error: validation.error };
        }
        return { ok: true, data: validation.data };
    },
    buildInput: leadInputFromSubmitQuiz,
    success: { status: 200, message: 'Perfil registrado com sucesso.' },
    error: QUIZ_ERROR_OPTIONS,
    onValidated: (data) => ({
        destinosCount: data.destinos?.length ?? 0,
    }),
});
