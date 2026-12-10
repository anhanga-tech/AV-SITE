import React from 'react';
import { MDXProvider } from '@mdx-js/react';
import type { MDXComponents } from 'mdx/types';
import { Seo } from '../components/Seo';
import { BreadcrumbSchema } from '../components/schemas/BreadcrumbSchema';
import { FAQPageSchema } from '../components/schemas/FAQPageSchema';
import { WebPageSchema } from '../components/schemas/WebPageSchema';
import { BLOG_PROSE_CLASSES } from '../components/blog/blogProse';
import GuiaAprovacao from '../content/corporativo/aprovacao-de-viagens.mdx';
import {
  APROVACAO_FAQ_ITEMS,
  DESCRIPTION,
  INFOGRAPHIC_ALT,
  INFOGRAPHIC_SRC,
  PAGE_URL,
  PROPOSAL_HREF,
  TITLE,
} from '../data/aprovacaoDeViagens';

// Tabelas de 3 colunas não cabem em telas estreitas: rolagem horizontal só dentro da tabela.
const mdxComponents: MDXComponents = {
  table: (props) => (
    <div className="-mx-2 overflow-x-auto px-2">
      <table {...props} />
    </div>
  ),
};

const AprovacaoDeViagens: React.FC = () => (
  <div className="bg-anhanga-light pt-32 pb-20">
    <Seo title={TITLE} description={DESCRIPTION} canonical={PAGE_URL} />
    <WebPageSchema name="Quem aprova a viagem a trabalho? Guia para pequenas empresas" url={PAGE_URL} description={DESCRIPTION} />
    <BreadcrumbSchema
      items={[
        { name: 'Home', item: 'https://www.anhanga.tur.br/' },
        { name: 'Corporativo', item: 'https://www.anhanga.tur.br/corporativo/' },
        { name: 'Aprovação de viagens', item: PAGE_URL },
      ]}
    />
    <FAQPageSchema items={APROVACAO_FAQ_ITEMS} />

    <article className="container mx-auto max-w-3xl px-6">
      <h1 className="mb-8 text-center text-4xl font-black leading-tight text-anhanga-dark md:text-5xl">
        Quem aprova a viagem a trabalho? Guia para pequenas empresas
      </h1>

      <figure className="mx-auto mb-12 max-w-xl">
        <img
          src={INFOGRAPHIC_SRC}
          alt={INFOGRAPHIC_ALT}
          width={1080}
          height={2927}
          fetchPriority="high"
          decoding="async"
          className="h-auto w-full rounded-3xl shadow-lg"
        />
      </figure>

      <div className="rounded-[2.5rem] border border-zinc-100 bg-white p-8 shadow-xl md:p-14">
        <MDXProvider components={mdxComponents}>
          <div data-aprovacao-viagens-body className={BLOG_PROSE_CLASSES}>
            <GuiaAprovacao />
          </div>
        </MDXProvider>

        <hr className="my-10 border-zinc-200" />

        <div className="text-center">
          <p className="mb-6 text-xl font-black text-anhanga-dark">Quer organizar as viagens da sua equipe?</p>
          {/* <a> e não <Link>: a navegação completa deixa o navegador rolar até #contato;
              o ScrollToTop do router voltaria ao topo de /corporativo. */}
          <a
            href={PROPOSAL_HREF}
            data-tracking="aprovacao-viagens-proposta"
            className="inline-flex items-center justify-center rounded-2xl bg-anhanga-yellow hover:bg-anhanga-yellowHover px-8 py-4 text-lg font-bold text-anhanga-dark shadow-[4px_4px_0px_rgba(0,0,0,0.2)] transition hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_rgba(0,0,0,0.2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-action"
          >
            Pedir proposta de gestão de viagens
          </a>
        </div>
      </div>
    </article>
  </div>
);

export default AprovacaoDeViagens;
