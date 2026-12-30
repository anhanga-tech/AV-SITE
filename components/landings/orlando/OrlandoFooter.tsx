/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useFooterRuntimeMetadata } from "../../../lib/footer-runtime";
import { BRAND_LOGO_BLUE_URL } from "../../../lib/media-assets";
import { openContactModal } from "../../../utils/contactForm";
import { LandingContactLinks } from "../shared/LandingContactLinks";
import { landingWhatsAppHref } from "../shared/landing-contact";

const LOGO_URL = BRAND_LOGO_BLUE_URL;

export function OrlandoFooter() {
  const runtimeMetadata = useFooterRuntimeMetadata();

  return (
    <footer className="main-footer" id="contact">
      <div className="footer-content">
        <div className="footer-brand">
          <img
            src={LOGO_URL}
            alt="Anhangá Viagens"
            width="247"
            height="128"
            className="footer-logo"
          />
          <p className="footer-motto">
            Transformando sonhos em destinos inesquecíveis.
          </p>
        </div>

        <div className="footer-social">
          <h3>Siga-nos</h3>
          <div className="social-links">
            <a
              href="https://instagram.com/anhangaviagens"
              target="_blank"
              rel="noopener noreferrer"
            >
              Instagram
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
            <a
              href="https://facebook.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              Facebook
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
            <a
              href={landingWhatsAppHref()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                openContactModal({ source: 'orlando', destination: 'Orlando' });
              }}
              className="btn-whatsapp btn-specialist"
              data-no-whatsapp-cta
              data-tracking="footer-whatsapp-orlando"
            >
              WhatsApp
            </a>
          </div>
        </div>
      </div>

      <div className="footer-bottom">
        <LandingContactLinks source="orlando" className="mb-4" />
        <p>
          &copy; {runtimeMetadata ? `${runtimeMetadata.currentYear} ` : ""}
          ANHANGÁ TURISMO - TODOS OS DIREITOS RESERVADOS.
        </p>
        <p>Feito com ❤️ pela anhangá.tech • 2026</p>
      </div>
    </footer>
  );
}
