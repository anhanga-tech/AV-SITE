import React, { useState } from 'react';
import { Menu, X, MessageCircle } from 'lucide-react';
import { NAVIGATION_LINKS } from './constants';
import { WAITLIST_SECTION_ID } from './constants';
import { BRAND_LOGO_BLUE_URL } from '../../../lib/media-assets';
import { useScrolled } from '../../Header/useScrolled';

/**
 * Navbar com links de WhatsApp incluindo parâmetros de tracking.
 * Usa getWhatsAppLink() para capturar automaticamente UTMs, gclid, fbclid, ttclid, cid.
 */
interface NavbarCta {
  href: string;
  label: string;
  mobileLabel: string;
  ariaLabel: string;
  /** Sufixo dos ids e do data-tracking (ex.: `lolla-waitlist`). */
  trackingId: string;
}

interface NavbarProps {
  links?: { name: string; href: string }[];
  cta?: NavbarCta;
}

const WAITLIST_CTA: NavbarCta = {
  href: `#${WAITLIST_SECTION_ID}`,
  label: 'Lista de Espera',
  mobileLabel: 'Entrar na Lista',
  ariaLabel: 'Ir para a lista de espera',
  trackingId: 'lolla-waitlist',
};

const Navbar: React.FC<NavbarProps> = ({ links = NAVIGATION_LINKS, cta = WAITLIST_CTA }) => {
  const [isOpen, setIsOpen] = useState(false);
  // rAF-throttled scroll hook (shared with Header/BackToTop) instead of an
  // unthrottled listener that called setState on every native scroll event.
  const scrolled = useScrolled(50);

  const logoUrl = BRAND_LOGO_BLUE_URL;

  return (
    <nav className={`fixed w-full z-50 transition-[padding,background-color,box-shadow] duration-300 ${scrolled ? 'bg-white shadow-md py-2' : 'bg-transparent py-4'}`} aria-label="Menu principal">
      <div className="container mx-auto px-4 flex justify-between items-center">
        {/* Logo */}
        <a href="/" className="flex items-center" aria-label="Anhangá Viagens - Página Inicial">
          <img
            src={logoUrl}
            alt="Anhangá Viagens"
            width="154"
            height="80"
            className={`h-16 md:h-20 w-auto transition duration-300 ${!scrolled ? 'brightness-0 invert' : ''}`}
          />
        </a>

        {/* Desktop Nav */}
        <div className="hidden md:flex items-center gap-8">
          {links.map((link) => (
            <a
              key={link.name}
              href={link.href}
              className={`font-bold text-sm uppercase tracking-wide hover:text-anhanga-yellow transition-colors focus:outline-none focus:ring-2 focus:ring-anhanga-yellow rounded-sm px-2 ${scrolled ? 'text-zinc-700' : 'text-white'}`}
            >
              {link.name}
            </a>
          ))}
          <a
            href={cta.href}
            className="bg-anhanga-yellow text-anhanga-darkBlue px-5 py-2 rounded-full font-bold text-sm flex items-center gap-2 hover:bg-anhanga-yellowHover transition-colors shadow-md focus:outline-none focus:ring-4 focus:ring-anhanga-yellow/50"
            aria-label={cta.ariaLabel}
            id={`btn-${cta.trackingId}-header`}
            data-tracking={`navbar-desktop-${cta.trackingId}`}
          >
            <MessageCircle size={16} aria-hidden="true" />
            {cta.label}
          </a>
        </div>

        {/* Mobile Menu Button */}
        <button
          type="button"
          className="md:hidden text-anhanga-yellow focus:outline-none focus:ring-2 focus:ring-anhanga-blue rounded p-1"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-label={isOpen ? "Fechar menu de navegação" : "Abrir menu de navegação"}
        >
          {isOpen ? <X size={32} className="text-zinc-800" /> : <Menu size={32} color={scrolled ? '#0056D2' : '#FFD600'} />}
        </button>
      </div>

      {/* Mobile Menu */}
      {isOpen && (
        <div className="absolute top-full left-0 w-full bg-white shadow-xl py-6 flex flex-col items-center gap-6 md:hidden">
          {links.map((link) => (
            <a
              key={link.name}
              href={link.href}
              className="text-anhanga-darkBlue font-bold text-lg rounded-sm px-2 focus:outline-none focus:ring-2 focus:ring-anhanga-darkBlue"
              onClick={() => setIsOpen(false)}
            >
              {link.name}
            </a>
          ))}
          <a
            href={cta.href}
            onClick={() => setIsOpen(false)}
            className="bg-anhanga-yellow text-anhanga-darkBlue px-8 py-3 rounded-full font-bold focus:outline-none focus:ring-4 focus:ring-anhanga-yellow/50"
            id={`btn-${cta.trackingId}-mobile`}
            data-tracking={`navbar-mobile-${cta.trackingId}`}
          >
            {cta.mobileLabel}
          </a>
        </div>
      )}
    </nav>
  );
};

export default Navbar;
