import React from 'react';
import { MessageCircle } from 'lucide-react';
import { openContactModal, type ContactModalOptions } from '../../../utils/contactForm';

interface ButtonProps {
  text: string;
  className?: string;
  variant?: 'primary' | 'secondary' | 'outline';
  fullWidth?: boolean;
  href?: string;
  id?: string;
  dataTestId?: string;
  dataWhatsappLocation?: string;
  dataTracking?: string;
  /** Contexto do modal de contato, usado quando não há `href`. */
  contact?: ContactModalOptions;
}

const DEFAULT_CONTACT: ContactModalOptions = { source: 'lollapalooza' };

/**
 * Botão CTA para WhatsApp - Versão Safari-Safe
 * 
 * IMPORTANTE: Não usa fake loading nem preventDefault.
 * O href é preenchido com a URL do WhatsApp incluindo todos os parâmetros de tracking.
 * A navegação é 100% nativa, garantindo funcionamento no iOS/Safari.
 */
const BASE_STYLES = "inline-flex items-center justify-center gap-2 px-8 py-4 rounded-full font-bold transition duration-300 transform hover:scale-105 shadow-lg text-lg uppercase tracking-wide cursor-pointer select-none";

const VARIANTS = {
  primary: "bg-anhanga-yellow text-anhanga-darkBlue hover:bg-anhanga-yellowHover",
  secondary: "bg-white text-anhanga-blue hover:bg-zinc-100",
  outline: "border-2 border-white text-white hover:bg-white hover:text-anhanga-blue"
};

const Button: React.FC<ButtonProps> = ({ text, className = '', variant = 'primary', fullWidth = false, href, id, dataTestId, dataWhatsappLocation, dataTracking, contact = DEFAULT_CONTACT }) => {
  const widthClass = fullWidth ? "w-full" : "";

  const sharedProps = {
    className: `${BASE_STYLES} ${VARIANTS[variant]} ${widthClass} ${className}`,
    id,
    'data-testid': dataTestId,
    'data-whatsapp-location': dataWhatsappLocation,
    'data-tracking': dataTracking,
  };

  if (href) {
    return (
      <a href={href} {...sharedProps}>
        <MessageCircle size={24} />
        <span>{text}</span>
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        openContactModal(contact);
      }}
      {...sharedProps}
    >
      <MessageCircle size={24} />
      <span>{text}</span>
    </button>
  );
};

export default Button;
