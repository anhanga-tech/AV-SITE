import React from 'react';
import { Link } from 'react-router-dom';
import { TrainFront } from 'lucide-react';

export const TRANSIT_GUIDE_PATH = '/blog/como-se-locomover-em-sao-paulo-shows/';

/** Só informa: a agência não oferece transporte nesta página. */
const TransitGuideLink: React.FC = () => (
  <aside className="container mx-auto mb-10 px-4" aria-label="Guia de deslocamento em São Paulo">
    <p className="flex items-start gap-3 rounded-2xl bg-anhanga-light p-5 text-base leading-relaxed text-zinc-700 md:p-6">
      <TrainFront size={20} className="mt-1 shrink-0 text-anhanga-blue" aria-hidden="true" />
      <span>
        O transporte fica por sua conta, e a gente ajuda com informação:{' '}
        <Link
          to={TRANSIT_GUIDE_PATH}
          className="font-bold text-anhanga-blue underline underline-offset-4 hover:text-anhanga-darkBlue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-blue"
        >
          veja como se locomover em São Paulo com segurança
        </Link>
        , da chegada à volta depois do show.
      </span>
    </p>
  </aside>
);

export default TransitGuideLink;
