import React from 'react';
import '../../src/fonts/outfit.css';
import { Link } from 'react-router-dom';
import { Seo } from '../../components/Seo';
import { LandingFAQ } from '../../components/LandingFAQ';
import LollapaloozaApp from '../../components/landings/lollapalooza/LollapaloozaApp';
import { openContactModal } from '../../utils/contactForm';
import { WAITLIST_SECTION_ID } from '../../components/landings/lollapalooza/constants';
import { BreadcrumbSchema } from '../../components/schemas/BreadcrumbSchema';
import { FAQPageSchema } from '../../components/schemas/FAQPageSchema';
import { ServiceSchema } from '../../components/schemas/ServiceSchema';

import './lollapalooza.css';

const LOLLAPALOOZA_FAQ_ITEMS = [
  {
    question: 'Os pacotes para o Lollapalooza 2026 estão esgotados?',
    answer: 'Sim. A campanha de pacotes 2026 foi encerrada com disponibilidade esgotada. Mantivemos esta página ativa para orientar quem pesquisou pela edição atual e abrir a lista de espera da edição 2027.'
  },
  {
    question: 'Como funciona a Lista de Espera Lolla 2027?',
    answer: 'Você deixa nome e e-mail nesta página e a Anhangá entra em contato quando a próxima campanha abrir. Isso ajuda a priorizar quem já demonstrou interesse na experiência do festival.'
  },
  {
    question: 'Qual a melhor região para se hospedar durante o festival?',
    answer: 'As regiões com acesso facilitado à Linha 9 - Esmeralda, além de bairros como Pinheiros e Vila Olímpia, seguem sendo as mais estratégicas para quem quer logística inteligente nos dias de evento.'
  },
  {
    question: 'O pacote inclui transporte até o autódromo?',
    answer: 'Não. O transporte não está incluso. A gente considera o acesso à Linha 9-Esmeralda na hora de sugerir o hotel.'
  },
  {
    question: 'Posso montar um pacote personalizado para 2027?',
    answer: 'Sim. A lista de espera serve justamente para identificar quem quer prioridade quando retomarmos orçamento, hospedagem e operação para a próxima edição do Lollapalooza.'
  }
];

const LollapaloozaLanding: React.FC = () => {
  return (
    <>
      <Seo
        title="Lollapalooza 2027: Lista de Espera"
        description="A campanha do Lollapalooza 2026 foi encerrada com sucesso. Entre na lista de espera 2027 para receber prioridade quando os próximos pacotes abrirem."
        canonical="https://www.anhanga.tur.br/lollapalooza/"
        noHreflang
      />
      <ServiceSchema
        name="Lista de Espera Lollapalooza Brasil 2027"
        description="Página oficial da Anhangá para acompanhar a campanha esgotada do Lollapalooza 2026 e captar interessados na próxima edição."
        serviceUrl="https://www.anhanga.tur.br/lollapalooza/"
        serviceType="Lista de espera para pacote de viagem de festival"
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
            <h2 className="text-3xl md:text-4xl font-black text-brand-dark mb-4">2026 encerrou forte. 2027 já está no radar.</h2>
            <p className="text-zinc-700 text-lg leading-relaxed mb-5">
              A página do <strong>Lollapalooza Brasil</strong> continua no ar porque a campanha 2026 foi um sucesso e segue relevante para quem pesquisa logística, hotel e planejamento de festival em São Paulo. Agora, o foco é transformar essa procura em prioridade para a próxima edição.
            </p>
            <p className="text-zinc-700 text-lg leading-relaxed mb-5">
              Se você quer chegar antes da próxima abertura, entre na <strong>Lista de Espera Lolla 2027</strong>. A <strong>Anhangá Viagens</strong> é uma{' '}
              <Link to="/" className="text-anhanga-actionInk font-semibold hover:underline">
                agência de viagens em São Paulo
              </Link>{' '}
              com foco em atendimento consultivo e <strong>viagens personalizadas</strong>, do planejamento inicial ao suporte no destino.
            </p>
            <h3 className="text-xl md:text-2xl font-extrabold text-brand-dark mb-3">O que segue valendo para quem quer ir ao festival</h3>
            <ul className="list-disc list-inside text-zinc-700 space-y-1 mb-6">
              <li>Hospedagem próxima a rotas de acesso ao festival</li>
              <li>Orientação sobre como chegar pela Linha 9 – Esmeralda (transporte não incluso)</li>
              <li>Planejamento diário para os três dias de evento</li>
              <li>Suporte por WhatsApp para ajustes durante a viagem, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília)</li>
              <li>Curadoria de restaurantes e experiências em São Paulo ao redor do festival</li>
            </ul>
            <p className="text-zinc-700 text-lg leading-relaxed mb-6">
              Enquanto a próxima edição não abre, você também pode explorar outros roteiros da Anhangá e continuar pesquisando o festival com a referência desta landing evergreen.
            </p>
            <div className="flex flex-wrap gap-3">
              <a
                href={`#${WAITLIST_SECTION_ID}`}
                className="px-5 py-3 rounded-full bg-white border border-zinc-200 text-brand-dark font-semibold hover:border-brand-cyan/40 transition-colors"
                data-tracking="footer-lollapalooza-waitlist"
              >
                Entrar na lista de espera 2027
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
