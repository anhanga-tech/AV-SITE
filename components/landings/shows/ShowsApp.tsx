import React, { Suspense, lazy } from 'react';
import { MessageCircle } from 'lucide-react';
import { ClientOnly } from '../../ClientOnly';
import Button from '../lollapalooza/Button';
import Footer from '../lollapalooza/Footer';
import Navbar from '../lollapalooza/Navbar';
import PackageFeatures from '../lollapalooza/PackageFeatures';
import WhyUs from '../lollapalooza/WhyUs';
import { getShowsReferenceDate, getUpcomingShows, SHOWS, SHOWS_CONTACT_SOURCE, type Show } from '../../../lib/shows';
import ShowsAgenda from './ShowsAgenda';
import ShowsHero from './ShowsHero';
import ShowsPlanner from './ShowsPlanner';
import {
  getVenueStyle,
  PLANNER_CTA_LABEL,
  PLANNER_SECTION_ID,
  SHOWS_FEATURES,
  SHOWS_NAV_CTA,
  SHOWS_NAV_LINKS,
  SHOWS_WHY_US,
  SHOWS_WHY_US_IMAGE,
  VENUES,
  VENUES_MAP_COPY,
} from './content';

const VenueMap = lazy(() => import('../lollapalooza/VenueMap'));

const PLANNER_HREF = `#${PLANNER_SECTION_ID}`;

// Leaflet só roda no navegador. No prerender a mesma informação sai em texto.
const VenueListFallback: React.FC = () => (
  <section className="relative z-20 -mt-10 mb-10 px-4" aria-label="Locais de show em São Paulo">
    <div className="container mx-auto">
      <div className="rounded-3xl bg-white p-6 shadow-2xl md:p-8">
        <h3 className="mb-6 text-2xl font-black text-anhanga-darkBlue">
          {VENUES_MAP_COPY.titleLead} {VENUES_MAP_COPY.titleHighlight}
        </h3>
        <ul className="grid gap-6 md:grid-cols-2">
          {VENUES.map((venue) => (
            <li key={venue.name}>
              <p className="font-bold text-anhanga-darkBlue">{venue.name}</p>
              <p className="text-sm text-zinc-700">{venue.description} {venue.transitInfo}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
);

interface ShowsAppProps {
  /** Agenda já filtrada; por padrão, os próximos shows na data do build. */
  shows?: Show[];
  /** Conteúdo extra (FAQ), no fim do <main>. */
  children?: React.ReactNode;
}

function ShowsApp({ shows = getUpcomingShows(SHOWS, getShowsReferenceDate()), children }: ShowsAppProps) {
  return (
    <div className="landing-lollapalooza font-sans antialiased text-zinc-800 bg-white selection:bg-anhanga-yellow selection:text-anhanga-darkBlue">
      <Navbar links={SHOWS_NAV_LINKS} cta={SHOWS_NAV_CTA} />
      <main id="main-content">
        <ShowsHero />
        <ShowsAgenda shows={shows} />
        <ShowsPlanner shows={shows} />
        <ClientOnly fallback={<VenueListFallback />}>
          <Suspense fallback={<VenueListFallback />}>
            <VenueMap pois={VENUES} mainPin={null} poiStyle={getVenueStyle} copy={VENUES_MAP_COPY} />
          </Suspense>
        </ClientOnly>
        <PackageFeatures
          features={SHOWS_FEATURES}
          badge="Hospedagem para shows"
          titleLead="Você escolhe o show."
          titleHighlight="A gente encontra o hotel."
          cta={{ text: PLANNER_CTA_LABEL, href: PLANNER_HREF, id: 'btn-shows-planner-mid', dataTracking: 'mid-shows-planner' }}
        />
        <WhyUs
          items={SHOWS_WHY_US}
          image={SHOWS_WHY_US_IMAGE}
          caption="O hotel é com a gente."
          titleHighlight="A gente cuida do hotel."
        />
        {children}
        <section className="py-24 bg-anhanga-blue relative overflow-hidden" aria-labelledby="shows-cta-heading">
          <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '30px 30px' }} aria-hidden="true" />
          <div className="container mx-auto px-4 text-center relative z-10">
            <h2 id="shows-cta-heading" className="text-4xl md:text-5xl font-black text-white mb-8 leading-tight">
              Já sabe qual é o show?
            </h2>
            <p className="text-xl text-blue-100 mb-10 max-w-2xl mx-auto">
              Fale com a gente e receba opções de hotel para a data.
            </p>
            <Button
              text={PLANNER_CTA_LABEL}
              href={PLANNER_HREF}
              className="text-xl px-12 py-5 shadow-2xl"
              dataTracking="footer-shows-planner"
              id="btn-shows-planner-footer"
            />
          </div>
        </section>
      </main>
      <Footer
        source={SHOWS_CONTACT_SOURCE}
        note="Nota: nesta página a Anhangá oferece hospedagem. Ingressos e transporte não estão inclusos. Nomes de artistas, eventos e locais pertencem aos seus titulares."
      />
      <a
        href={PLANNER_HREF}
        className="fixed bottom-6 right-6 z-40 flex items-center justify-center gap-2 rounded-full bg-anhanga-yellow px-4 py-3 text-xs font-black uppercase tracking-wider text-anhanga-darkBlue shadow-2xl transition-transform duration-300 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-darkBlue"
        data-tracking="floating-shows-planner"
      >
        <MessageCircle size={18} aria-hidden="true" />
        Planejar ida
      </a>
    </div>
  );
}

export default ShowsApp;
