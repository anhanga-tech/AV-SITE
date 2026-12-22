import React from 'react';
import '../../src/fonts/outfit.css';
import { Link } from 'react-router-dom';
import { LandingFAQ } from '../../components/LandingFAQ';
import { Seo } from '../../components/Seo';
import ShowsApp from '../../components/landings/shows/ShowsApp';
import { SHOWS_FAQ } from '../../components/landings/shows/content';
import { BreadcrumbSchema } from '../../components/schemas/BreadcrumbSchema';
import { FAQPageSchema } from '../../components/schemas/FAQPageSchema';
import { ServiceSchema } from '../../components/schemas/ServiceSchema';
import { SHOWS_ROUTE } from '../../lib/shows';

import './lollapalooza.css';

const CANONICAL = `https://www.anhanga.tur.br${SHOWS_ROUTE}`;
const DESCRIPTION =
  'Vai a um show em São Paulo? A Anhangá encontra o hotel de acordo com o local do show. Veja a agenda e a estação mais próxima de cada palco.';

const ShowsSaoPauloLanding: React.FC = () => (
  <>
    <Seo title="Shows em São Paulo: Agenda e Onde Ficar" description={DESCRIPTION} canonical={CANONICAL} noHreflang />
    <ServiceSchema
      name="Hospedagem para shows em São Paulo"
      description={DESCRIPTION}
      serviceUrl={CANONICAL}
      serviceType="Hospedagem para shows e festivais"
      areaServed="São Paulo e Brasil"
    />
    <BreadcrumbSchema
      items={[
        { name: 'Home', item: 'https://www.anhanga.tur.br/' },
        { name: 'Shows em São Paulo', item: CANONICAL },
      ]}
    />
    <FAQPageSchema items={SHOWS_FAQ} />
    <div className="bg-anhanga-light py-2 border-b border-zinc-100 relative z-[60]">
      <div className="container mx-auto px-6">
        <Link to="/" className="text-sm font-medium text-zinc-600 hover:text-anhanga-blue transition-colors">
          ← Voltar para o site principal
        </Link>
      </div>
    </div>
    <ShowsApp>
      <LandingFAQ items={SHOWS_FAQ} subtitle="O que você precisa saber antes de planejar a viagem." />
    </ShowsApp>
  </>
);

export default ShowsSaoPauloLanding;
