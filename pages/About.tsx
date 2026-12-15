import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Seo } from '../components/Seo';
import { OrganizationSchema } from '../components/schemas/OrganizationSchema';
import { BreadcrumbSchema } from '../components/schemas/BreadcrumbSchema';
import { FAQPageSchema } from '../components/schemas/FAQPageSchema';
import { PersonSchema } from '../components/schemas/PersonSchema';
import { WebPageSchema } from '../components/schemas/WebPageSchema';
import { ORGANIZATION_ID } from '../components/schemas/schema-ids';
import { HeroSection } from '../components/about/HeroSection';
import { HistoriaSection } from '../components/about/HistoriaSection';
import { ExpertiseSection } from '../components/about/ExpertiseSection';
import { TrustSection } from '../components/about/TrustSection';
import { ConsultoresSection } from '../components/about/ConsultoresSection';
import { TrustFaqSection } from '../components/about/TrustFaqSection';
import { CtaSection } from '../components/about/CtaSection';
import { getReviewSummary } from '../data/reviewsAdapter';
import { AUTHORS } from '../data/blogData';
import { getAuthorEntityId, getAuthorUrl } from '../utils/author';
import googleReviewsRaw from '../data/googleReviews.json';
import type { GoogleReviewsData } from '../types/reviews';

const ORG_NAME = 'Anhangá Viagens';
const ORG_URL = 'https://www.anhanga.tur.br/';
const ABOUT_DESCRIPTION =
  'Agência de viagens em São Paulo com atendimento consultivo e roteiros sob medida — sem pacote pronto. Credenciada Cadastur, agente Beto Carrero World.';

const reviewSummary = getReviewSummary(googleReviewsRaw as GoogleReviewsData);

// FAQ de entidade/confiança — respostas answer-first e verificáveis, o padrão
// que motores de resposta (ChatGPT, Gemini, Perplexity) extraem para
// *recomendar* a marca, não só citar fatos. A mesma fonte alimenta o FAQPage
// JSON-LD e a seção visível (TrustFaqSection) — sem drift.
const TRUST_FAQ_ITEMS = [
  {
    question: 'A Anhangá Viagens é confiável?',
    answer:
      'Sim. A Anhangá Viagens é uma agência de turismo registrada no Cadastur (Ministério do Turismo) sob o CNPJ 37.036.732/0001-41, com endereço registrado em São Paulo, na Av. Dom Pedro I, 773 — Vila Monumento. É agente credenciado do Beto Carrero World e do Hopi Hari e parceira da Norwegian Cruise Line (NCL). O atendimento é consultivo e humano, com suporte por WhatsApp durante a viagem, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília).',
  },
  {
    question: 'A Anhangá é registrada no Cadastur?',
    answer:
      'Sim. O registro no Cadastur, cadastro oficial do Ministério do Turismo do Brasil, é 37.036.732/0001-41 — o mesmo número do CNPJ. O Cadastur é a autorização que habilita uma empresa a operar legalmente como agência de turismo no país.',
  },
  {
    question: 'Quais credenciamentos e parcerias a Anhangá possui?',
    answer:
      'A Anhangá é agente credenciado do Beto Carrero World e do Hopi Hari, parceira da Norwegian Cruise Line (NCL) para cruzeiros e registrada no Cadastur do Ministério do Turismo. Esses credenciamentos permitem emitir ingressos, pacotes e reservas oficiais desses parceiros com condições e suporte diretos.',
  },
  {
    question: 'Como funciona o atendimento da Anhangá?',
    answer:
      'O atendimento é consultivo, não de balcão. Um consultor humano desenha o roteiro dia a dia conforme seu perfil e orçamento — sem pacotes prontos de prateleira. Você aprova a proposta com todos os custos listados antes de qualquer emissão e conta com suporte por WhatsApp durante a viagem, de segunda a sexta, das 9h às 19h, e sábado, das 10h às 15h (horário de Brasília). O primeiro contato pode ser pelo chat com IA no site ou por WhatsApp, e todo o atendimento é online.',
  },
  {
    question: 'A Anhangá tem atendimento presencial?',
    answer:
      'Não. A Anhangá trabalha 100% online e não recebe clientes no local. O atendimento é por WhatsApp, telefone, e-mail ou pelo chat com IA do site, para viajantes de todo o Brasil. O endereço registrado da empresa é Av. Dom Pedro I, 773 — Vila Monumento, São Paulo (SP), CEP 01552-001.',
  },
  {
    question: 'A Anhangá atende viagens corporativas e em grupo?',
    answer:
      'Sim. Além do atendimento consultivo para viajantes individuais e famílias, a Anhangá organiza viagens corporativas, eventos e viagens de incentivo para empresas e grupos, com um consultor dedicado cuidando de logística, orçamento e prazos. Conheça o atendimento corporativo em anhanga.tur.br/corporativo.',
  },
];

// Consultores expostos como entidades Person (E-E-A-T) ligados à organização.
const TEAM = [AUTHORS['felipe-william'], AUTHORS['queila-oliveira']].filter(Boolean);

const About: React.FC = () => {
  const { hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const id = hash.replace('#', '');
      const element = document.getElementById(id);
      if (element) {
        const timer = setTimeout(() => {
          element.scrollIntoView({ behavior: 'smooth' });
        }, 100);
        return () => clearTimeout(timer);
      }
    } else {
      window.scrollTo(0, 0);
    }
  }, [hash]);

  return (
    <div data-about-page className="bg-brand-surface pt-32 pb-20">
      {/*
        No-JS / pre-hydration fallback: framer-motion serializes `initial`
        styles (opacity:0) into the prerendered HTML. Without JS the reveal
        never fires, so the sections would ship blank. This forces them
        visible when scripts are disabled; with JS it's inert and the
        entrances animate normally.
      */}
      <noscript>
        <style>{`[data-about-page] [style*="opacity"]{opacity:1!important}`}</style>
      </noscript>
      <Seo
        title="Sobre a Anhangá Viagens | Agência de Viagens em São Paulo"
        description={ABOUT_DESCRIPTION}
        canonical="https://www.anhanga.tur.br/sobre/"
      />
      <OrganizationSchema
        aggregateRating={reviewSummary ? {
          ratingValue: reviewSummary.averageRating,
          reviewCount: reviewSummary.totalReviews,
        } : undefined}
      />
      <WebPageSchema
        type="AboutPage"
        name="Sobre a Anhangá Viagens"
        url="https://www.anhanga.tur.br/sobre/"
        description={ABOUT_DESCRIPTION}
        aboutOrganization
      />
      <FAQPageSchema items={TRUST_FAQ_ITEMS} />
      {TEAM.map((member) => (
        <PersonSchema
          key={member.id}
          id={`person-${member.id}`}
          entityId={getAuthorEntityId(member.id)}
          url={getAuthorUrl(member.id)}
          name={member.name}
          image={member.image}
          description={member.bio}
          jobTitle={member.role}
          sameAs={member.social ? (Object.values(member.social).filter(Boolean) as string[]) : undefined}
          worksFor={{ name: ORG_NAME, url: ORG_URL, id: ORGANIZATION_ID }}
        />
      ))}
      <BreadcrumbSchema
        items={[
          { name: 'Home', item: 'https://www.anhanga.tur.br/' },
          { name: 'Sobre Nós', item: 'https://www.anhanga.tur.br/sobre/' },
        ]}
      />

      <MotionConfig reducedMotion="user">
        <div className="container mx-auto px-6">
          <HeroSection />
          <HistoriaSection />
          <ExpertiseSection />
          <TrustSection />
          <ConsultoresSection team={TEAM} />
          <TrustFaqSection items={TRUST_FAQ_ITEMS} />
          <CtaSection />
        </div>
      </MotionConfig>
    </div>
  );
};

export default About;
