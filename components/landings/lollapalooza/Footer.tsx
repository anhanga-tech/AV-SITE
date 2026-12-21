import React from 'react';
import { useFooterRuntimeMetadata } from '../../../lib/footer-runtime';
import { BRAND_LOGO_WHITE_URL } from '../../../lib/media-assets';
import { triggerResetBanner } from '@/lib/consent';
import { LandingContactLinks } from '../shared/LandingContactLinks';

interface FooterProps {
  /** Origem gravada no lead aberto pelo bloco de contato. */
  source?: string;
  note?: string;
}

const DEFAULT_NOTE = 'Nota: Este site comercializa pacotes de viagem (hospedagem, transporte e turismo). Ingressos para o evento não estão inclusos no pacote base.';

const Footer: React.FC<FooterProps> = ({ source = 'lollapalooza', note = DEFAULT_NOTE }) => {
  const logoUrl = BRAND_LOGO_WHITE_URL;
  const runtimeMetadata = useFooterRuntimeMetadata();

  return (
    <footer className="bg-zinc-900 text-zinc-400 py-12 border-t border-zinc-800">
      <div className="container mx-auto px-4">
        <div className="flex flex-col md:flex-row justify-between items-center mb-8">
          <div className="mb-4 md:mb-0">
            <img
              src={logoUrl}
              alt="Anhangá Viagens"
              width="154"
              height="80"
              className="h-20 w-auto brightness-0 invert opacity-90"
            />
          </div>
        </div>

        <div className="border-t border-zinc-800 pt-8 text-center md:text-left text-sm">
          <p className="mb-2">© {runtimeMetadata ? `${runtimeMetadata.currentYear} ` : ''}Anhangá Viagens. Todos os direitos reservados.</p>
          <p>
            Anhangá Viagens - Especialistas em experiências.
            <br className="md:hidden" />
            Pacotes de viagem para eventos e festivais.
          </p>
          <LandingContactLinks source={source} className="mt-4 md:items-start" />
          <p className="mt-4 text-xs opacity-80">
            {note}
          </p>
          <p className="mt-3 text-xs opacity-80">
            <button
              type="button"
              onClick={triggerResetBanner}
              className="underline underline-offset-2 hover:opacity-100 transition-opacity"
            >
              Gerenciar cookies
            </button>
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
