import { useEffect, useRef, useState } from 'react';
import { normalizeWhatsappNumber } from '../../../lib/lead-logic';
import { getWhatsAppLink } from '../../../utils/whatsapp';
import { pushFormAnalyticsEvent } from '../../../utils/formAnalytics';

interface WhatsAppUpgradeProps {
    profileName: string;
    mainDestName: string;
    firstName: string;
    baseWaUrl: string;
    onPhoneSubmit: (phone: string) => Promise<boolean>;
}

function maskPhone(v: string): string {
    const d = v.replace(/\D/g, '');
    // Não truncar o DDI nem os últimos dígitos ao colar um número internacional.
    if (v.trimStart().startsWith('+') || d.length > 11) return v;
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function WhatsAppUpgrade({ profileName, mainDestName, firstName, baseWaUrl, onPhoneSubmit }: WhatsAppUpgradeProps) {
    const [phone, setPhone] = useState('');
    const [status, setStatus] = useState<'idle' | 'pending' | 'error' | 'saved'>('idle');
    const pending = status === 'pending';
    const submitted = status === 'saved';
    const doneCtaRef = useRef<HTMLAnchorElement | null>(null);

    const normalizedPhone = normalizeWhatsappNumber(phone);
    const isValid = normalizedPhone !== null;

    // On success, move focus to the next primary action so keyboard and screen
    // reader users land on it without hunting (autoFocus is unreliable on <a>).
    useEffect(() => {
        if (submitted) doneCtaRef.current?.focus();
    }, [submitted]);

    async function handleSubmit() {
        if (!normalizedPhone || pending || submitted) return;
        setStatus('pending');
        pushFormAnalyticsEvent({
            event: 'field_complete',
            formType: 'quiz_lead',
            formId: 'quiz-whatsapp-enrichment',
            fieldName: 'whatsapp',
            destination: mainDestName,
        });
        try {
            const saved = await onPhoneSubmit(normalizedPhone);
            setStatus(saved ? 'saved' : 'error');
        } catch {
            setStatus('error');
        }
    }

    function trackWhatsAppOpened() {
        pushFormAnalyticsEvent({
            event: 'whatsapp_opened',
            formType: 'quiz_lead',
            formId: 'quiz-whatsapp-enrichment',
            destination: mainDestName,
        });
    }

    const waUrl = isValid && submitted
        ? getWhatsAppLink(
            `Oi! Sou ${firstName}. Descobri no Quiz da Anhangá que meu perfil é ${profileName} e meu próximo destino pode ser ${mainDestName}. Bora planejar essa viagem?`,
          )
        : baseWaUrl;

    if (submitted) {
        return (
            <div className="quiz-wa-upgrade quiz-wa-upgrade--done" role="status">
                <p className="quiz-wa-upgrade-done">
                    Perfeito! Agora é só abrir o WhatsApp.
                </p>
                <a
                    ref={doneCtaRef}
                    className="btn-whatsapp btn-specialist quiz-btn quiz-btn-primary quiz-btn-lg"
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={trackWhatsAppOpened}
                    data-tracking="result-quiz-whatsapp"
                >
                    Montar minha viagem
                    <span className="sr-only"> (abre em nova aba)</span>
                    <span className="quiz-arrow">→</span>
                </a>
            </div>
        );
    }

    return (
        <div className="quiz-wa-upgrade">
            <p className="quiz-wa-upgrade-label">
                Quer continuar essa conversa pelo WhatsApp?
            </p>
            <div className="quiz-wa-upgrade-row">
                <input
                    type="tel"
                    className="quiz-wa-input"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="(11) 99999-9999"
                    value={phone}
                    disabled={pending}
                    onChange={(e) => {
                        setPhone(maskPhone(e.target.value));
                        setStatus('idle');
                    }}
                    aria-label="Número de WhatsApp (opcional)"
                    aria-describedby="quiz-wa-hint"
                />
                <button
                    type="button"
                    className={`quiz-btn quiz-btn-primary ${isValid ? 'quiz-btn--ready' : ''}`}
                    onClick={() => void handleSubmit()}
                    disabled={!isValid || pending}
                    aria-describedby="quiz-wa-hint"
                >
                    {pending ? 'Enviando…' : 'Enviar'}
                </button>
            </div>
            {status === 'error' && (
                <p role="alert" className="quiz-result-fineprint quiz-result-fineprint--warn">
                    Não foi possível confirmar o envio do seu número. Tente novamente ou abra o WhatsApp abaixo.
                </p>
            )}
            {/* Botão nasce desabilitado até haver DDD + número; o texto é a instrução, não só o estado desabilitado.
                Fica sempre visível: sumir aos 10 dígitos zeraria a descrição do campo antes do 11º dígito do celular. */}
            <p id="quiz-wa-hint" className="m-0 text-xs text-slate-500">
                Opcional: digite o DDD e o número para enviar
            </p>
            <a
                className="btn-whatsapp btn-specialist quiz-wa-skip"
                href={baseWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={trackWhatsAppOpened}
                data-tracking="result-quiz-skip"
            >
                Pular número e abrir WhatsApp →
                <span className="sr-only"> (abre em nova aba)</span>
            </a>
        </div>
    );
}
