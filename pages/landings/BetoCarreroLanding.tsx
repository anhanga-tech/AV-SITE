import React from 'react';
import { Link } from 'react-router-dom';
import BetoCarreroApp from '../../components/landings/beto-carrero/BetoCarreroApp';
import { Seo } from '../../components/Seo';
import { BreadcrumbSchema } from '../../components/schemas/BreadcrumbSchema';
import { FAQPageSchema } from '../../components/schemas/FAQPageSchema';
import { ServiceSchema } from '../../components/schemas/ServiceSchema';
import { LandingBlogGuides } from '../../components/landings/shared/LandingBlogGuides';
import { BETO_BLOG_GUIDES } from '../../components/landings/beto-carrero/betoBlogGuides';
import { openContactModal } from '../../utils/contactForm';
import { BETO_FAQ_ITEMS } from '../../components/landings/beto-carrero/betoFaqItems';

const BetoCarreroLanding: React.FC = () => {
  return (
    <>
      <Seo
        title="Pacote Beto Carrero World 2027"
        description="Pacote Beto Carrero 2027 com voo, hotel e ingresso, ou só o ingresso oficial. Veja preços por mês, a idade que paga e quantos dias ficar."
        canonical="https://www.anhanga.tur.br/beto-carrero/"
        noHreflang
      />
      <ServiceSchema
        name="Pacote Beto Carrero 2027"
        description="Planejamento de pacote para o Beto Carrero World com hotel, ingressos, transporte e suporte especializado."
        serviceUrl="https://www.anhanga.tur.br/beto-carrero/"
        serviceType="Pacote de viagem para parque temático"
        areaServed="São Paulo e Brasil"
      />
      {/* O hub /parques-brasil é o pai desta página na árvore do site — o
          breadcrumb precisa refletir isso, senão o par hub/filha declara
          hierarquias divergentes no JSON-LD. */}
      <BreadcrumbSchema
        items={[
          { name: 'Home', item: 'https://www.anhanga.tur.br/' },
          { name: 'Parques no Brasil', item: 'https://www.anhanga.tur.br/parques-brasil/' },
          { name: 'Pacote Beto Carrero', item: 'https://www.anhanga.tur.br/beto-carrero/' }
        ]}
      />
      <FAQPageSchema items={BETO_FAQ_ITEMS} />
      <div className="bg-brand-surface py-2 border-b border-zinc-100">
        <div className="container mx-auto px-6 flex flex-wrap items-center gap-x-5 gap-y-1">
          <Link to="/" className="text-sm font-medium text-zinc-500 hover:text-anhanga-action transition-colors flex items-center gap-1">
            ← Voltar para o site principal
          </Link>
          <Link to="/parques-brasil/" className="text-sm font-medium text-zinc-500 hover:text-anhanga-action transition-colors">
            Comparar com os outros parques do Brasil
          </Link>
          <Link to="/hopi-hari/" className="text-sm font-medium text-zinc-500 hover:text-anhanga-action transition-colors">
            Pacote Hopi Hari
          </Link>
        </div>
      </div>

      <BetoCarreroApp />
      <section className="bg-brand-surface border-t border-brand-cyan/10 py-14">
        <div className="container mx-auto px-6 max-w-5xl">
          <h2 className="text-3xl md:text-4xl font-black text-brand-dark mb-4">O que mandar para receber sua proposta</h2>
          <p className="text-zinc-700 text-lg leading-relaxed mb-5">
            Com estas quatro respostas, um consultor já consegue montar o pacote e dizer se a sua data é boa:
          </p>
          <ul className="list-disc list-inside text-zinc-700 text-lg space-y-1 mb-6">
            <li>Cidade de saída e se vocês preferem ir de avião ou de carro</li>
            <li>Datas possíveis, mesmo que aproximadas</li>
            <li>Quantas pessoas vão e a idade de cada criança</li>
            <li>Só o parque ou também praia, como Balneário Camboriú e Bombinhas</li>
          </ul>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                openContactModal({ source: 'beto-carrero' });
              }}
              className="btn-whatsapp btn-specialist px-5 py-3 rounded-full bg-anhanga-action text-anhanga-dark font-bold hover:brightness-105 transition-colors"
              data-tracking="footer-betocarrero"
              data-testid="cta-betocarrero-specialist"
            >
              Falar com especialista
            </button>
            <Link to="/orlando/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors">
              Ver pacotes para Orlando
            </Link>
            <Link to="/blog/disney-ou-beto-carrero/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors">
              Comparar com a Disney
            </Link>
            <a href="https://www.betocarrero.com.br/" target="_blank" rel="noopener noreferrer" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors">
              Site Oficial Beto Carrero
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
          </div>
        </div>
      </section>
      <LandingBlogGuides guides={BETO_BLOG_GUIDES} />
    </>
  );
};

export default BetoCarreroLanding;
