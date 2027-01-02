import React from 'react';
import '../../src/fonts/outfit.css';
import { Link } from 'react-router-dom';
import { Seo } from '../../components/Seo';
import { LandingFAQ } from '../../components/LandingFAQ';
import LollapaloozaApp from '../../components/landings/lollapalooza/LollapaloozaApp';
import { openContactModal } from '../../utils/contactForm';
import { STAY_SECTION_ID } from '../../components/landings/lollapalooza/constants';
import { BreadcrumbSchema } from '../../components/schemas/BreadcrumbSchema';
import { FAQPageSchema } from '../../components/schemas/FAQPageSchema';
import { ServiceSchema } from '../../components/schemas/ServiceSchema';

import './lollapalooza.css';

const LOLLAPALOOZA_FAQ_ITEMS = [
  {
    question: 'Ainda dá para reservar hospedagem para o Lollapalooza 2027?',
    answer: 'Sim. A Anhangá procura hospedagem em São Paulo para quem vai ao festival, de acordo com os dias, a cidade de saída e o orçamento. As opções dependem da disponibilidade dos hotéis na hora da cotação.'
  },
  {
    question: 'Quando é o Lollapalooza Brasil 2027?',
    answer: 'Nos dias 19, 20 e 21 de março de 2027, no Autódromo de Interlagos, em São Paulo. Segundo a organização, os portões abrem às 11h e o evento termina à 1h da manhã.'
  },
  {
    question: 'O pacote inclui ingresso?',
    answer: 'Não. A gente cuida da hospedagem. O ingresso é vendido no canal oficial do festival, a Ticketmaster Brasil.'
  },
  {
    question: 'O pacote inclui transporte até o autódromo?',
    answer: 'Não. O transporte não está incluso. A gente considera o acesso à Linha 9-Esmeralda na hora de sugerir o hotel.'
  },
  {
    question: 'Qual a melhor região para se hospedar durante o festival?',
    answer: 'Bairros com acesso à Linha 9-Esmeralda, que atende a estação Autódromo, facilitam a chegada. Pinheiros e Vila Olímpia são boas opções para quem também quer bares e restaurantes por perto.'
  },
  {
    question: 'Quantas noites devo reservar?',
    answer: 'Conte a noite de cada dia de festival, inclusive a do último, porque os shows terminam de madrugada. Quem vai nos três dias costuma precisar de pelo menos três noites, de sexta para segunda.'
  }
];

const LollapaloozaLanding: React.FC = () => {
  return (
    <>
      <Seo
        title="Pacote Lollapalooza 2027: Hotel em SP"
        description="Hospedagem para o Lollapalooza Brasil 2027, de 19 a 21 de março, em Interlagos. Conte seus dias de show e receba opções de hotel da Anhangá."
        canonical="https://www.anhanga.tur.br/lollapalooza/"
        noHreflang
      />
      <ServiceSchema
        name="Hospedagem para o Lollapalooza Brasil 2027"
        description="Hospedagem para o Lollapalooza Brasil 2027, de 19 a 21 de março, em Interlagos. Conte seus dias de show e receba opções de hotel da Anhangá."
        serviceUrl="https://www.anhanga.tur.br/lollapalooza/"
        serviceType="Hospedagem para shows e festivais"
        areaServed="São Paulo e Brasil"
      />
      <BreadcrumbSchema
        items={[
          { name: 'Home', item: 'https://www.anhanga.tur.br/' },
          { name: 'Lollapalooza Brasil', item: 'https://www.anhanga.tur.br/lollapalooza/' }
        ]}
      />
      <FAQPageSchema items={LOLLAPALOOZA_FAQ_ITEMS} />
      <div className="bg-brand-surface py-2 border-b border-zinc-100 relative z-[60]">
        <div className="container mx-auto px-6">
          <Link to="/" className="text-sm font-medium text-zinc-500 hover:text-brand-cyan transition-colors flex items-center gap-1 font-sans">
            ← Voltar para o site principal
          </Link>
        </div>
      </div>

      <LollapaloozaApp>
        <LandingFAQ items={LOLLAPALOOZA_FAQ_ITEMS} />
        <section className="bg-brand-surface border-t border-brand-cyan/10 py-14">
          <div className="container mx-auto px-6 max-w-5xl">
            <h2 className="text-3xl md:text-4xl font-black text-brand-dark mb-4">Onde ficar para o Lollapalooza 2027</h2>
            <p className="text-zinc-700 text-lg leading-relaxed mb-5">
              O <strong>Lollapalooza Brasil 2027</strong> acontece nos dias 19, 20 e 21 de março, no Autódromo de Interlagos, na Zona Sul de São Paulo. O local fica longe do centro, então o acesso ao trem conta tanto quanto o preço da diária.
            </p>
            <ul className="list-disc list-inside text-zinc-700 space-y-2 mb-6">
              <li><strong>Pinheiros:</strong> tem estação da Linha 9-Esmeralda, com trem direto até a estação Autódromo, e muitos bares e restaurantes.</li>
              <li><strong>Vila Olímpia e Berrini:</strong> também ficam na Linha 9, mais perto de Interlagos.</li>
              <li><strong>Avenida Paulista:</strong> boa para quem quer aproveitar a cidade, mas o caminho até o festival exige trocar de linha.</li>
            </ul>
            <p className="text-zinc-700 text-lg leading-relaxed mb-5">
              O evento termina à 1h da manhã. Confira o horário do último trem antes de sair do hotel. O nosso guia explica{' '}
              <Link to="/blog/como-se-locomover-em-sao-paulo-shows/" className="text-anhanga-actionInk font-semibold hover:underline">
                como ir e voltar de shows em São Paulo
              </Link>.
            </p>
            <p className="text-zinc-700 text-lg leading-relaxed mb-6">
              A <strong>Anhangá Viagens</strong> é uma{' '}
              <Link to="/" className="text-anhanga-actionInk font-semibold hover:underline">
                agência de viagens em São Paulo
              </Link>{' '}
              e cuida da sua hospedagem. O atendimento por WhatsApp funciona de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília).
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href={`#${STAY_SECTION_ID}`}
                className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors"
                data-tracking="footer-lollapalooza-stay"
              >
                Pedir hospedagem para o Lolla 2027
              </a>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  openContactModal({ source: 'lollapalooza' });
                }}
                className="btn-whatsapp btn-specialist px-5 py-3 rounded-full bg-anhanga-action text-anhanga-dark font-bold hover:brightness-105 transition-colors"
                data-tracking="footer-lollapalooza-whatsapp"
              >
                Falar com especialista
              </button>
              <Link to="/shows-em-sao-paulo/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-anhanga-dark font-semibold hover:border-anhanga-blue/40 transition-colors">
                Ver outros shows em São Paulo
              </Link>
              <Link to="/orlando/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors">
                Ver pacotes para Orlando
              </Link>
              <Link to="/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors">
                Conhecer a Anhangá Viagens
              </Link>
              <Link to="/blog/" className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors">
                Ler guia de festivais
              </Link>
            </div>
          </div>
        </section>
      </LollapaloozaApp>
    </>
  );
};

export default LollapaloozaLanding;
