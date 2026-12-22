import { useMemo, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Seo } from '../../components/Seo';
import { BreadcrumbSchema } from '../../components/schemas/BreadcrumbSchema';
import { useQuizCapture } from '../../hooks/useQuizCapture';
import type { HoneypotProps } from '../../hooks/useAntiBot';
import { getWhatsAppLink } from '../../utils/whatsapp';
import { pushFormAnalyticsEvent } from '../../utils/formAnalytics';
import { matchProfile, type ProfileKey } from '../../lib/quiz-scoring';
import { deriveQuizLeadName } from '../../lib/quiz-logic';
import { clearQuizPrefillCookie, readQuizPrefillCookie, type QuizPrefill } from '../../lib/quiz-prefill-cookie';
import {
    selectMainDestination,
    selectInspirationDestinations,
} from '../../lib/quiz-destinations';
import {
    QUIZ_QUESTIONS,
    TRAVELER_PROFILES,
    buildAnswersSummary,
    type QuizAnswers,
    type LeadForm,
} from '../../data/quiz';
import { HeroScreen } from '../../components/landings/quiz/HeroScreen';
import { QuestionScreen } from '../../components/landings/quiz/QuestionScreen';
import { PreLeadScreen } from '../../components/landings/quiz/PreLeadScreen';
import { ResultScreen } from '../../components/landings/quiz/ResultScreen';
import './quiz-anhanga.css';

/** Pré-preenchimento vindo de links de e-mail (`/quiz?email=&nome=&sobrenome=&skip=true`).
 *  A borda (`lib/quiz-prefill-redirect.ts`) tira esses dados da URL antes de o
 *  HTML carregar — senão o Pageview automático do Zaraz os levaria ao GA4 — e
 *  os entrega no cookie `quiz_prefill`, lido uma vez aqui e apagado em seguida.
 *  Quando skip=true, o stage 'lead' é omitido e o webhook inclui skipped:true.
 */
function useQuizPrefill(): QuizPrefill {
    const [prefill] = useState(readQuizPrefillCookie);
    useEffect(() => {
        clearQuizPrefillCookie();
    }, []);
    return prefill;
}

/* ==========================================================================
   Tipos do orquestrador
   ========================================================================== */

type Stage =
    | { kind: 'hero' }
    | { kind: 'question'; index: number }
    | { kind: 'lead' }
    | { kind: 'result' };

/* ==========================================================================
   StageContent — renderiza a tela correta do quiz
   ========================================================================== */

interface StageContentProps {
    stage: Stage;
    answers: QuizAnswers;
    profileKey: ProfileKey | null;
    leadForm: LeadForm | null;
    leadInitialValues: Partial<LeadForm>;
    baseWaUrl: string;
    submitFailed: boolean;
    isSubmitting: boolean;
    onStart: () => void;
    onAnswerQ: (qId: string, value: string[]) => void;
    onNextQ: (currentIndex: number) => void;
    onBackQ: (currentIndex: number) => void;
    onLeadSubmit: (data: LeadForm, skipped?: boolean) => void;
    onRestart: () => void;
    onGo: (next: Stage, dir?: 'forward' | 'back') => void;
    onPhoneSubmit: (phone: string) => Promise<boolean>;
    honeypotProps: HoneypotProps;
}

function StageContent({
    stage, answers, profileKey, leadForm, leadInitialValues, baseWaUrl, submitFailed, isSubmitting,
    onStart, onAnswerQ, onNextQ, onBackQ, onLeadSubmit, onRestart, onGo, onPhoneSubmit, honeypotProps,
}: StageContentProps) {
    if (stage.kind === 'hero') return <HeroScreen onStart={onStart} />;
    if (stage.kind === 'question') {
        const q = QUIZ_QUESTIONS[stage.index];
        return (
            <QuestionScreen
                key={q.id}
                q={q}
                qIndex={stage.index}
                total={QUIZ_QUESTIONS.length}
                value={answers[q.id]}
                onChange={(v) => onAnswerQ(q.id, v)}
                onNext={() => onNextQ(stage.index)}
                onBack={() => onBackQ(stage.index)}
            />
        );
    }
    if (stage.kind === 'lead') {
        const leadProfileKey = matchProfile(answers);
        return (
            <PreLeadScreen
                profile={TRAVELER_PROFILES[leadProfileKey]}
                onSubmit={onLeadSubmit}
                onBack={() => onGo({ kind: 'question', index: QUIZ_QUESTIONS.length - 1 }, 'back')}
                isSubmitting={isSubmitting}
                initialValues={leadInitialValues}
                honeypotProps={honeypotProps}
            />
        );
    }
    if (stage.kind === 'result' && profileKey && leadForm) {
        const mainDest = selectMainDestination(profileKey, answers.destino ?? []);
        const inspirations = selectInspirationDestinations(profileKey, mainDest);
        return (
            <ResultScreen
                profile={TRAVELER_PROFILES[profileKey]}
                mainDest={mainDest}
                inspirations={inspirations}
                lead={leadForm}
                onRestart={onRestart}
                baseWaUrl={baseWaUrl}
                submitFailed={submitFailed}
                onPhoneSubmit={onPhoneSubmit}
            />
        );
    }
    return null;
}

/* ==========================================================================
   Componente principal
   ========================================================================== */

interface QuizState {
    stage: Stage;
    direction: 'forward' | 'back';
    answers: QuizAnswers;
    leadForm: LeadForm | null;
    profileKey: ProfileKey | null;
    baseWaUrl: string;
    submitFailed: boolean;
}

type QuizAction =
    | { type: 'GO'; stage: Stage; direction?: 'forward' | 'back' }
    | { type: 'ANSWER'; qId: string; value: string[] }
    | { type: 'SUBMIT_RESULT'; leadForm: LeadForm; profileKey: ProfileKey; baseWaUrl: string }
    | { type: 'SUBMIT_FAILED' }
    | { type: 'SUBMIT_RECOVERED' }
    | { type: 'RESTART' };

const QUIZ_INITIAL_STATE: QuizState = {
    stage: { kind: 'hero' },
    direction: 'forward',
    answers: {},
    leadForm: null,
    profileKey: null,
    baseWaUrl: '',
    submitFailed: false,
};

function quizReducer(state: QuizState, action: QuizAction): QuizState {
    switch (action.type) {
        case 'GO': return { ...state, stage: action.stage, direction: action.direction ?? 'forward' };
        case 'ANSWER': return { ...state, answers: { ...state.answers, [action.qId]: action.value } };
        case 'SUBMIT_RESULT': return { ...state, leadForm: action.leadForm, profileKey: action.profileKey, baseWaUrl: action.baseWaUrl, submitFailed: false };
        case 'SUBMIT_FAILED': return { ...state, submitFailed: true };
        case 'SUBMIT_RECOVERED': return { ...state, submitFailed: false };
        case 'RESTART': return { ...QUIZ_INITIAL_STATE };
    }
}

type QuizSubmitInput = Parameters<ReturnType<typeof useQuizCapture>['submitQuiz']>[0];

/** Builds the submit-quiz payload shared by the initial reveal submit and the
 *  later WhatsApp enrichment submit, so both stay in sync on a single source. */
function buildQuizSubmitInput(
    form: LeadForm,
    pKey: ProfileKey,
    answers: QuizAnswers,
    opts: { skipped: boolean; whatsapp?: string },
): QuizSubmitInput {
    const profile = TRAVELER_PROFILES[pKey];
    const mainDest = selectMainDestination(pKey, answers.destino ?? []);
    const { firstName, lastName } = deriveQuizLeadName(form.nome, form.sobrenome);
    const bantSummary = `Quiz Anhangá · Perfil: ${profile.name} · Destino: ${mainDest.name} · ${buildAnswersSummary(answers)}`;

    return {
        firstName,
        lastName,
        email: form.email,
        whatsapp: opts.whatsapp,
        profileKey: pKey,
        profileName: profile.name,
        bantSummary,
        destinos: answers.destino ?? [],
        skipped: opts.skipped,
        newsletterOptIn: form.aceite,
    };
}

export default function QuizAnhangaLanding() {
    const prefill = useQuizPrefill();
    const [state, dispatch] = useReducer(quizReducer, QUIZ_INITIAL_STATE);
    const { stage, direction, answers, leadForm, profileKey, baseWaUrl, submitFailed } = state;
    const { submitQuiz, isSubmitting, honeypotProps } = useQuizCapture();

    // Synchronous re-entrancy guard: handleLeadSubmit navigates to the result
    // screen before awaiting submitQuiz, so the disabled button can race with the
    // unmount. This ref blocks a second submit fired in the same tick, preventing
    // duplicate leads in the CRM.
    const submittingRef = useRef(false);

    // Pré-preenche o PreLeadScreen quando o link de e-mail traz dados mas o form não é
    // pulado (skip ausente/false). O `aceite` segue de fora: opt-in explícito.
    const leadInitialValues = useMemo<Partial<LeadForm>>(
        () => ({ nome: prefill.nome, sobrenome: prefill.sobrenome, email: prefill.email }),
        [prefill.nome, prefill.sobrenome, prefill.email],
    );

    const go = useCallback((next: Stage, dir: 'forward' | 'back' = 'forward') => {
        dispatch({ type: 'GO', stage: next, direction: dir });
        window.scrollTo(0, 0);
    }, []);

    function start() { go({ kind: 'question', index: 0 }); }

    function answerQ(qId: string, value: string[]) {
        dispatch({ type: 'ANSWER', qId, value });
    }

    function nextQ(currentIndex: number) {
        if (currentIndex + 1 >= QUIZ_QUESTIONS.length) {
            if (prefill.skip) {
                // Lead já conhecido — pula formulário e dispara diretamente
                void handleLeadSubmit(
                    { nome: prefill.nome, sobrenome: prefill.sobrenome, email: prefill.email, aceite: true },
                    true,
                );
            } else {
                go({ kind: 'lead' });
            }
        } else {
            go({ kind: 'question', index: currentIndex + 1 });
        }
    }

    function backQ(currentIndex: number) {
        if (currentIndex === 0) go({ kind: 'hero' }, 'back');
        else go({ kind: 'question', index: currentIndex - 1 }, 'back');
    }

    async function handleLeadSubmit(form: LeadForm, skipped = false) {
        if (submittingRef.current) return;
        submittingRef.current = true;

        const pKey = matchProfile(answers);
        const profile = TRAVELER_PROFILES[pKey];
        const mainDest = selectMainDestination(pKey, answers.destino ?? []);

        const firstName = form.nome.trim().split(/\s+/)[0] || 'Viajante';
        const waMsg = `Oi! Sou ${firstName}. Descobri no Quiz da Anhangá que meu perfil é ${profile.name} e meu próximo destino pode ser ${mainDest.name}. Bora planejar essa viagem?`;
        const waUrl = getWhatsAppLink(waMsg);

        dispatch({ type: 'SUBMIT_RESULT', leadForm: form, profileKey: pKey, baseWaUrl: waUrl });
        go({ kind: 'result' });

        const result = await submitQuiz(buildQuizSubmitInput(form, pKey, answers, { skipped }));
        submittingRef.current = false;

        if (!result.ok) {
            pushFormAnalyticsEvent({
                event: 'submit_failure',
                formType: 'quiz_lead',
                formId: 'quiz-anhanga',
                errorType: result.code,
                destination: mainDest.name,
            });
            dispatch({ type: 'SUBMIT_FAILED' });
        } else {
            pushFormAnalyticsEvent({
                event: 'submit_success',
                formType: 'quiz_lead',
                formId: 'quiz-anhanga',
                destination: mainDest.name,
            });
        }
    }

    // Phone is captured only on the result screen, after the lead already exists.
    // Re-submit to enrich the existing Odoo contact with the WhatsApp
    // number; suppress the conversion event so it isn't double-counted.
    // When the first submit failed, this one is the retry that creates the lead:
    // the conversion has not fired yet, so it fires here once confirmed.
    const handlePhoneSubmit = useCallback(async (phone: string) => {
        if (!leadForm || !profileKey) return false;
        const result = await submitQuiz(
            buildQuizSubmitInput(leadForm, profileKey, answers, { skipped: prefill.skip, whatsapp: phone }),
            { trackConversion: submitFailed },
        );
        if (!submitFailed || !result.ok) return result.ok;

        dispatch({ type: 'SUBMIT_RECOVERED' });
        pushFormAnalyticsEvent({
            event: 'submit_success',
            formType: 'quiz_lead',
            formId: 'quiz-anhanga',
            destination: selectMainDestination(profileKey, answers.destino ?? []).name,
        });
        return true;
    }, [leadForm, profileKey, answers, prefill.skip, submitFailed, submitQuiz]);

    function restart() {
        dispatch({ type: 'RESTART' });
        window.scrollTo(0, 0);
    }

    const stageKey = stage.kind === 'question' ? `q-${stage.index}` : stage.kind;

    return (
        <>
            <Seo
                title="Quiz de Destinos | Descubra seu próximo rolê — Anhangá Viagens"
                description="6 perguntas rápidas para descobrir seu perfil de viajante e os destinos que mais combinam com você. Gratuito e sem compromisso."
                canonical="https://www.anhanga.tur.br/quiz/"
                robots="noindex, follow"
                noHreflang
            />
            <BreadcrumbSchema
                items={[
                    { name: 'Início', item: 'https://www.anhanga.tur.br/' },
                    { name: 'Quiz de Destinos', item: 'https://www.anhanga.tur.br/quiz/' },
                ]}
            />
            <main id="main-content" className="quiz-page">
                <div className="quiz-app">
                    <div className={`quiz-stage quiz-stage--slide quiz-stage--${direction}`}>
                        <div className="quiz-stage-inner" key={stageKey}>
                            <StageContent
                                stage={stage}
                                answers={answers}
                                profileKey={profileKey}
                                leadForm={leadForm}
                                leadInitialValues={leadInitialValues}
                                baseWaUrl={baseWaUrl}
                                submitFailed={submitFailed}
                                isSubmitting={isSubmitting}
                                onStart={start}
                                onAnswerQ={answerQ}
                                onNextQ={nextQ}
                                onBackQ={backQ}
                                onLeadSubmit={(data, skipped) => void handleLeadSubmit(data, skipped)}
                                onRestart={restart}
                                onGo={go}
                                onPhoneSubmit={handlePhoneSubmit}
                                honeypotProps={honeypotProps}
                            />
                        </div>
                    </div>
                </div>
            </main>
        </>
    );
}
