import React from 'react';
import { BedDouble } from 'lucide-react';
import { STAY_SECTION_ID } from './constants';

/**
 * Botão flutuante que leva ao formulário de hospedagem.
 */
const WhatsAppFloating: React.FC = () => {
  return (
    <a
      href={`#${STAY_SECTION_ID}`}
      className="fixed bottom-6 right-6 z-50 bg-anhanga-yellow text-anhanga-darkBlue px-4 py-3 rounded-full shadow-2xl hover:scale-110 transition-transform duration-300 flex items-center justify-center gap-2 animate-pulse hover:animate-none font-black uppercase text-xs tracking-wider"
      aria-label="Hotel Lolla 2027: ir para o formulário"
      id="btn-lolla-stay-floating"
      data-tracking="floating-lolla-stay"
    >
      <BedDouble size={18} aria-hidden="true" />
      Hotel Lolla 2027
    </a>
  );
};

export default WhatsAppFloating;
