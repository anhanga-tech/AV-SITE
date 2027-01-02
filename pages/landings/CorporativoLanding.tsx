import React, { useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { BreadcrumbSchema } from '@/components/schemas/BreadcrumbSchema';
import { ServiceSchema } from '@/components/schemas/ServiceSchema';
import { CorpNav } from '@/components/landings/corporativo/CorpNav';
import { CorpHero } from '@/components/landings/corporativo/CorpHero';
import { CorpPillars } from '@/components/landings/corporativo/CorpPillars';
import { CorpProcess } from '@/components/landings/corporativo/CorpProcess';
import { CorpIncentive } from '@/components/landings/corporativo/CorpIncentive';
import { CorpWhatsAppBand } from '@/components/landings/corporativo/CorpWhatsAppBand';
import { CorpContactSection } from '@/components/landings/corporativo/CorpContactSection';
import { CorpFooter } from '@/components/landings/corporativo/CorpFooter';

const CorporativoLanding: React.FC = () => {
    useEffect(() => {
        if (typeof window !== 'undefined' && window.dataLayer) {
            window.dataLayer.push({
                event: 'landing_view',
                campaign: 'corporativo',
                landing_type: 'b2b',
            });
        }
    }, []);

    return (
        <>
            <Seo
                title="Agência de viagens corporativas em São Paulo | Anhangá"
                description="Viagens corporativas para micro e pequenas empresas: viagem a trabalho, incentivo, confraternização e evento, com consultor dedicado e faturamento no CNPJ."
                canonical="https://www.anhanga.tur.br/corporativo/"
            />
            <ServiceSchema
                name="Viagens corporativas"
                description="Viagens a trabalho, de incentivo, confraternização e evento para micro e pequenas empresas, com consultor dedicado e faturamento no CNPJ."
                serviceUrl="https://www.anhanga.tur.br/corporativo/"
                serviceType="Gestão de viagens corporativas"
            />
            <BreadcrumbSchema
                items={[
                    { name: 'Início', item: 'https://www.anhanga.tur.br/' },
                    { name: 'Corporativo', item: 'https://www.anhanga.tur.br/corporativo/' },
                ]}
            />
            {/*
              No-JS / pre-hydration fallback: framer-motion serializes `initial`
              styles (opacity:0) into the prerendered HTML. Without JS the reveal
              never fires, so the sections would ship blank. This forces them
              visible when scripts are disabled; with JS it's inert and the
              entrances animate normally.
            */}
            <noscript>
                <style>{`[data-corp-landing] [style*="opacity"]{opacity:1!important}`}</style>
            </noscript>
            <MotionConfig reducedMotion="user">
            <div data-corp-landing className="bg-brand-surface min-h-screen font-sans">
                <CorpNav />
                <main id="main-content">
                    <CorpHero />
                    <CorpPillars />
                    <CorpProcess />
                    <CorpIncentive />
                    <CorpWhatsAppBand />
                    <CorpContactSection />
                    <nav aria-label="Outros serviços" className="bg-brand-surface py-12 border-t border-zinc-100">
                        <div className="container mx-auto px-6 text-center">
                            <p className="text-sm text-zinc-500 font-medium mb-4">Conheça também</p>
                            <div className="flex flex-wrap justify-center gap-3">
                                <Link to="/consultoria-de-viagem/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-action">
                                    Consultoria de Viagem
                                </Link>
                                <Link to="/melhor-idade/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-action">
                                    Viagens Melhor Idade
                                </Link>
                                <Link to="/cruzeiros/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-action">
                                    Cruzeiros pelo Brasil
                                </Link>
                            </div>
                        </div>
                    </nav>
                </main>
                <CorpFooter source="corporativo" />
            </div>
            </MotionConfig>
        </>
    );
};

export default CorporativoLanding;
