import React from 'react';
import {
    InstagramLogo,
    FacebookLogo,
    Phone,
    Envelope,
    MapPin,
    Heart,
} from '@phosphor-icons/react';
import { getBlogHomeUrl } from '../utils/blog';
import { triggerResetBanner } from '@/lib/consent';
import { useFooterRuntimeMetadata } from '../lib/footer-runtime';
import { ANHANGA_TECH_LOGO_URL, BRAND_LOGO_WHITE_URL } from '../lib/media-assets';

const Footer: React.FC = () => {
    const runtimeMetadata = useFooterRuntimeMetadata();

    return (
        <footer className="relative bg-brand-dark text-zinc-300 pt-32 pb-32 md:pb-24 font-sans overflow-hidden">

            {/* Wavy Top Border */}
            <div className="absolute top-0 left-0 w-full overflow-hidden leading-none">
                <svg className="relative block w-[calc(100%+1.3px)] h-[80px]" data-name="Layer 1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 120" preserveAspectRatio="none">
                    <path d="M321.39,56.44c58-10.79,114.16-30.13,172-41.86,82.39-16.72,168.19-17.73,250.45-.39C823.78,31,906.67,72,985.66,92.83c70.05,18.48,146.53,26.09,214.34,3V0H0V27.35A600.21,600.21,0,0,0,321.39,56.44Z" fill="#f0f9ff"></path>
                </svg>
            </div>

            <div className="container mx-auto px-6 relative z-10">
                <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] gap-12 mb-16">

                    {/* Brand */}
                    <div>
                        <a
                            href="/"
                            className="inline-block mb-6 rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-cyan focus-visible:ring-offset-4"
                            aria-label="Anhangá Viagens - Home"
                        >
                            <img
                                src={BRAND_LOGO_WHITE_URL}
                                alt="Anhangá Viagens"
                                width="247"
                                height="128"
                                className="h-32 w-auto object-contain"
                            />
                        </a>
                        <p className="text-zinc-400 leading-relaxed max-w-sm font-medium">
                            Roteiros feitos do zero. Sem pacote pronto, sem estresse. <br />
                            Só a sua viagem.
                        </p>
                    </div>

                    {/* Links */}
                    <div>
                        <p className="font-bold text-white mb-6 uppercase tracking-wider text-xs">Menu</p>
                        <ul className="columns-2 gap-x-6 text-sm md:text-base font-medium [&>li]:mb-3 [&>li]:break-inside-avoid">
                            <li><a href="/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Agência de viagens em São Paulo</a></li>
                            <li><a href="/sobre/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Sobre a Anhangá</a></li>
                            <li><a href="/contato/" className="hover:text-anhanga-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-anhanga-action focus-visible:ring-offset-2 rounded px-1 -mx-1">Contato</a></li>
                            <li><a href={getBlogHomeUrl()} className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Blog de viagens e roteiros</a></li>
                            <li><a href="/orlando/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Pacotes para Orlando</a></li>
                            <li><a href="/parques-brasil/" className="hover:text-anhanga-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-anhanga-action focus-visible:ring-offset-2 rounded px-1 -mx-1">Parques do Brasil</a></li>
                            <li><a href="/beto-carrero/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Pacote Beto Carrero</a></li>
                            <li><a href="/hopi-hari/" className="hover:text-anhanga-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-anhanga-action focus-visible:ring-offset-2 rounded px-1 -mx-1">Pacote Hopi Hari</a></li>
                            <li><a href="/shows-em-sao-paulo/" className="hover:text-anhanga-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-anhanga-action focus-visible:ring-offset-2 rounded px-1 -mx-1">Shows em São Paulo</a></li>
                            <li><a href="/lollapalooza/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Lollapalooza Brasil</a></li>
                            <li><a href="/melhor-idade/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Pacotes Melhor Idade 50+</a></li>
                            <li><a href="/consultoria-de-viagem/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Consultoria de viagem</a></li>
                            <li><a href="/cruzeiros/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Cruzeiros pelo Brasil</a></li>
                            <li><a href="/corporativo/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Viagens corporativas</a></li>
                            <li><a href="/quiz/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Quiz de destinos</a></li>
                            <li><a href="/mapa-do-site/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Mapa do site</a></li>
                            <li><a href="/termos-de-uso/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Termos de Uso</a></li>
                            <li><a href="/politica-privacidade/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Política de Privacidade</a></li>
                            <li><a href="/exclusao-de-dados/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Exclusão de Dados</a></li>
                            <li><a href="/creditos-de-imagens/" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">Créditos de imagens</a></li>
                        </ul>
                    </div>

                    {/* Contact */}
                    <div>
                        <p className="font-bold text-white mb-6 uppercase tracking-wider text-xs">Fale Conosco</p>
                        <ul className="space-y-4 font-medium text-sm">
                            <li className="flex items-center gap-3">
                                <Phone className="size-5 text-brand-cyan" weight="fill" />
                                <a href="tel:+551152833309" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">(11) 5283-3309</a>
                            </li>
                            <li className="flex items-center gap-3">
                                <Envelope className="size-5 text-brand-cyan" weight="fill" />
                                <a href="mailto:contato@anhanga.tur.br" className="hover:text-brand-yellow transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2 rounded px-1 -mx-1">contato@anhanga.tur.br</a>
                            </li>
                            <li className="flex items-start gap-3">
                                <MapPin className="size-5 text-brand-cyan shrink-0 mt-1" weight="fill" />
                                <span className="leading-snug">Av. Dom Pedro I, 773<br />Vila Monumento, São Paulo-SP</span>
                            </li>
                        </ul>
                    </div>
                </div>

                {/* Bottom */}
                <div className="border-t border-white/10 pt-8 flex flex-col md:flex-row items-center justify-between gap-6">
                    <div className="flex gap-4 order-2 md:order-1">
                        <a
                            href="https://instagram.com/anhangaviagens"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-12 min-w-12 flex items-center justify-center bg-white/5 rounded-full hover:bg-brand-vibrant hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2"
                            aria-label="Siga a Anhangá Viagens no Instagram"
                        >
                            <InstagramLogo className="size-5" weight="fill" />
                        </a>
                        <a
                            href="https://facebook.com/profile.php?id=61585422494271"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-12 min-w-12 flex items-center justify-center bg-white/5 rounded-full hover:bg-brand-vibrant hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan focus-visible:ring-offset-2"
                            aria-label="Siga a Anhangá Viagens no Facebook"
                        >
                            <FacebookLogo className="size-5" weight="fill" />
                        </a>
                    </div>

                    <div className="flex flex-col md:items-end gap-2 text-center md:text-right order-1 md:order-2">
                        <div className="text-xs text-zinc-400 font-medium flex items-center justify-center md:justify-end gap-1">
                            Feito com <Heart className="size-3 text-red-500" weight="fill" aria-hidden="true" /> pela <img src={ANHANGA_TECH_LOGO_URL} alt="Anhangá.tech" width="80" height="16" loading="lazy" className="h-4 w-auto inline-block mx-1 align-sub" />
                            {runtimeMetadata ? ` • ${runtimeMetadata.currentYear}` : null}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-medium flex flex-wrap justify-center md:justify-end gap-x-2">
                            <span>ANHANGA TURISMO LTDA • CNPJ/Cadastur: <a href="https://cadastur.turismo.gov.br/hotsite/" target="_blank" rel="noopener noreferrer" className="hover:text-brand-yellow transition-colors underline underline-offset-2 focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-cyan rounded-sm px-0.5">37.036.732/0001-41<span className="sr-only"> (abre em nova aba)</span></a></span>
                        </div>
                        <div className="text-[10px] text-zinc-400 font-bold uppercase tracking-widest mt-2">
                            Conteúdo da equipe Anhangá Viagens
                            {runtimeMetadata ? ` • Última atualização: ${runtimeMetadata.lastUpdatedLabel}` : null}
                        </div>
                        <div className="text-[10px] text-zinc-400 mt-1">
                            <button
                                type="button"
                                onClick={triggerResetBanner}
                                className="underline underline-offset-2 hover:text-brand-yellow transition-colors"
                            >
                                Gerenciar cookies
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    );
};

export default Footer;
