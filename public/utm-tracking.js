/**
 * UTM & GA4 Client ID Tracking Script for WhatsApp Buttons
 * Captures marketing parameters and GA4 Client ID, then appends them to WhatsApp links.
 * v2.2 - Added sessionStorage persistence and specialist CTA tracking
 */
(function () {
    const SESSION_STORAGE_KEY = 'anhanga_tracking_data';
    const TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid', 'ttclid', 'wbraid', 'gbraid', 'msclkid'];

    // Nada carrega o gtag.js real do Google desde a migração pro Zaraz (Stape/GTM
    // removidos) — gtag() aqui é só o stub que empurra pro dataLayer, então
    // gtag('get', ..., 'client_id', callback) nunca chama o callback de verdade.
    // Sem isso, visitantes sem cookie _ga legado (todo visitante novo daqui pra
    // frente) nunca teriam ga_client_id, quebrando a correlação de conversão no
    // GA4 (achado de review). getGACid agora gera e persiste seu próprio ID
    // quando não existe nenhum, em vez de depender de um script do Google que
    // não roda mais.
    function getGACid(callback) {
        if (hasAnalyticsOptOut()) return;
        callback(getCookieCid() || getOrCreateOwnCid());
    }

    // Mesmo cookie de lib/analytics-opt-out.ts; este arquivo estático não importa módulos.
    function hasAnalyticsOptOut() {
        return /(?:^|;\s*)anhanga_analytics_optout=1(?:;|$)/.test(document.cookie);
    }

    function getCookieCid() {
        const m = document.cookie.match(/_ga=GA1\.\d+\.(\d+\.\d+)/);
        return m ? m[1] : null;
    }

    const OWN_CID_COOKIE = 'anhanga_ga_cid';

    function getOrCreateOwnCid() {
        const existing = document.cookie.match(new RegExp(OWN_CID_COOKIE + '=([^;]+)'));
        if (existing) return existing[1];

        const cid = Math.floor(Math.random() * 2147483647) + '.' + Math.floor(Date.now() / 1000);
        const expires = new Date(Date.now() + 730 * 24 * 60 * 60 * 1000).toUTCString();
        document.cookie = OWN_CID_COOKIE + '=' + cid + '; expires=' + expires + '; path=/; SameSite=Lax';
        return cid;
    }

    function readStoredTracking() {
        try {
            const stored = sessionStorage.getItem(SESSION_STORAGE_KEY);
            return stored ? JSON.parse(stored) : {};
        } catch {
            return {};
        }
    }

    function persistTracking(tracking) {
        try {
            sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(tracking));
        } catch {}
    }

    function hasRegisteredAdsConsent() {
        try {
            if (localStorage.getItem('anhanga_cookie_consent') !== 'marketing') return false;
            const raw = localStorage.getItem('anhanga_cookie_consent_meta');
            const meta = raw ? JSON.parse(raw) : null;
            return Boolean(meta && meta.registered === true);
        } catch {
            return false;
        }
    }

    const MARKETING_KEY_SET = new Set(TRACKING_PARAMS);

    function isMarketingKey(key) {
        return MARKETING_KEY_SET.has(key) || key === 'fbc' || key === 'fbp' || key.indexOf('hsa_') === 0;
    }

    function dropMarketing(tracking) {
        Object.keys(tracking).forEach((key) => {
            if (isMarketingKey(key)) delete tracking[key];
        });
    }

    function mergePendingAttribution(tracking) {
        const pending = window.__anhangaPendingAttribution;
        if (!pending || typeof pending !== 'object') return false;
        let found = false;
        Object.keys(pending).forEach((key) => {
            const value = pending[key];
            if (!value || !isMarketingKey(key)) return;
            tracking[key] = value;
            found = true;
        });
        return found;
    }

    function mergeUrlTracking(urlParams, tracking) {
        let foundInUrl = false;

        TRACKING_PARAMS.forEach((param) => {
            const value = urlParams.get(param);
            if (!value) return;

            tracking[param] = value;
            foundInUrl = true;
        });

        return foundInUrl;
    }

    function ensureFacebookClickTracking(tracking) {
        if (!tracking.fbclid || tracking.fbc) return;

        tracking.fbc = `fb.1.${Date.now()}.${tracking.fbclid}`;
        persistTracking(tracking);
    }

    function enrichTrackingWithCid(tracking) {
        getGACid((cid) => {
            if (!cid) return;

            tracking.cid = cid;
            persistTracking(tracking);
        });
    }

    function pushDataLayerEvent(payload) {
        if (typeof window === 'undefined' || !window.dataLayer) return;
        window.dataLayer.push(payload);
    }

    // Never send the raw URL in click events: query strings and hashes can contain
    // PII even when their parameter names look harmless. Form analytics uses the
    // richer redaction helper in utils/formAnalytics.ts; this static collector keeps
    // the safer minimal location because it cannot import the TypeScript helper.
    function getSafePageLocation() {
        try {
            const url = new URL(window.location.href);
            url.search = '';
            url.hash = '';
            return url.toString();
        } catch {
            return window.location.origin + window.location.pathname;
        }
    }

    function getElementText(element, fallback) {
        if (!element) return fallback;
        return (element.innerText || element.textContent || '').trim() || fallback;
    }

    function getClosestClickable(target) {
        return target.closest('a, button, [role="button"]');
    }

    // Só link wa.me de verdade conta. A classe .btn-whatsapp é visual: está em dezenas de
    // <button> que só abrem o ContactModal (blog, /cruzeiros/, /melhor-idade/pacotes-pastore/…),
    // e contar esses cliques fazia whatsapp_cta_click medir "abriu o formulário", não "foi ao
    // WhatsApp". A abertura do modal já é medida por form_view (ContactModal) e o envio por
    // submit_success/whatsapp_opened (hooks/useContactForm.ts).
    function getWhatsAppButton(target) {
        return target.closest('a[href*="wa.me"]');
    }

    function trackWhatsAppClick(target) {
        // Opt-out explícito: CTAs marcados data-no-whatsapp-cta (ex.: os links tipo whatsapp de
        // /links, que mantêm href=wa.me só como fallback de progressive enhancement — o clique de
        // verdade abre o ContactModal via openContactModal(), não navega pro WhatsApp na hora).
        // Sem isso, whatsapp_cta_click contaria "abriu o formulário" como "chegou no WhatsApp",
        // inflando a métrica mesmo quando a pessoa fecha o modal ou falha a validação — o handoff
        // real já é rastreado depois do envio bem-sucedido em hooks/useContactForm.ts.
        if (target.closest('[data-no-whatsapp-cta]')) return;

        const whatsappButton = getWhatsAppButton(target);
        if (!whatsappButton) return;

        const buttonText = getElementText(whatsappButton, 'WhatsApp Button');
        const trackingId = whatsappButton.getAttribute('data-tracking') || whatsappButton.id || 'not_set';

        pushDataLayerEvent({
            event: 'whatsapp_cta_click',
            event_category: 'engagement',
            event_label: whatsappButton.getAttribute('href') || 'unknown_whatsapp_link',
            button_text: buttonText,
            cta_id: trackingId,
            page_location: getSafePageLocation()
        });
    }

    function getSpecialistSourceElement(target) {
        const specialistButton = target.closest('.btn-specialist, [data-specialist-cta], a[href*="#contato"], a[href*="#contact"]');
        return {
            specialistButton,
            clickable: getClosestClickable(target),
        };
    }

    function isSpecialistCtaText(text) {
        if (!text) return false;

        const normalizedText = text.toLowerCase();
        return normalizedText.includes('especialista')
            || normalizedText.includes('orçamento')
            || normalizedText.includes('consultoria');
    }

    function trackSpecialistClick(target) {
        // Opt-out explícito: CTAs marcados data-no-specialist-cta (ex.: o link de
        // agendamento pago da consultoria, cujo texto "Agendar consultoria" casaria
        // no heurístico textual isSpecialistCtaText) não são pedidos de contato com
        // especialista da porta gratuita e não devem disparar specialist_cta_click.
        if (target.closest('[data-no-specialist-cta]')) return;

        const { specialistButton, clickable } = getSpecialistSourceElement(target);
        const sourceElement = specialistButton || clickable;
        const buttonText = specialistButton
            ? getElementText(specialistButton, '')
            : getElementText(clickable, '');

        if (!sourceElement || (!specialistButton && !isSpecialistCtaText(buttonText))) {
            return;
        }

        const trackingId = sourceElement.getAttribute('data-tracking') || sourceElement.id || 'not_set';
        pushDataLayerEvent({
            event: 'specialist_cta_click',
            event_category: 'engagement',
            event_label: buttonText || 'Specialist CTA',
            cta_id: trackingId,
            page_location: getSafePageLocation()
        });
    }

    function handleBodyClick(event) {
        const target = event.target;
        if (!target || typeof target.closest !== 'function') return;

        trackWhatsAppClick(target);
        trackSpecialistClick(target);
    }

    function initWhatsAppTracking() {
        const urlParams = new URLSearchParams(window.location.search);
        const tracking = readStoredTracking();
        const allowed = hasRegisteredAdsConsent();
        if (!allowed) dropMarketing(tracking);
        const foundInUrl = allowed && mergeUrlTracking(urlParams, tracking);
        const foundPending = allowed && mergePendingAttribution(tracking);

        if (foundInUrl || foundPending || !allowed) persistTracking(tracking);
        if (allowed) ensureFacebookClickTracking(tracking);
        enrichTrackingWithCid(tracking);
    }

    window.addEventListener('anhanga:marketing-consent', initWhatsAppTracking);
    window.addEventListener('anhanga:revoke-consent', function () {
        const tracking = readStoredTracking();
        dropMarketing(tracking);
        persistTracking(tracking);
    });

    // --- EVENT DELEGATION LOGIC ---
    document.body.addEventListener('click', handleBodyClick, { capture: true });

    // Inicialização: espera a página carregar + delay para GA4
    const init = () => setTimeout(initWhatsAppTracking, 1500);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
