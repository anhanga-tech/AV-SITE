import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import { buildShowContact, formatShowDates, type Show } from '../../../lib/shows';
import { openContactModal } from '../../../utils/contactForm';
import { AGENDA_SECTION_ID } from './content';

const CTA_CLASS =
  'mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-anhanga-yellow px-6 py-3 text-sm font-bold uppercase tracking-wide text-anhanga-darkBlue transition-colors hover:bg-anhanga-yellowHover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-yellow';

const ShowsAgenda: React.FC<{ shows: Show[] }> = ({ shows }) => (
  <section id={AGENDA_SECTION_ID} className="scroll-mt-24 bg-white py-20" aria-labelledby="agenda-heading">
    <div className="container mx-auto px-4">
      <h2 id="agenda-heading" className="max-w-3xl text-3xl md:text-5xl font-black leading-tight text-zinc-900">
        Qual show vai te trazer <span className="text-anhanga-blue">a São Paulo?</span>
      </h2>
      <p className="mt-4 mb-10 max-w-2xl text-lg text-zinc-600">
        {shows.length > 0
          ? 'Uma seleção do que vem por aí. Se o seu show não está aqui, a gente planeja do mesmo jeito.'
          : 'A gente está escolhendo os próximos shows. Já tem um em mente? Conte qual é no formulário abaixo.'}
      </p>

      {shows.length > 0 ? (
        <ul className="grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3">
          {shows.map((show) => (
            <li
              key={show.id}
              data-testid="show-card"
              className="flex min-h-[260px] flex-col rounded-3xl bg-anhanga-darkBlue p-6 text-white md:p-8"
            >
              <p className="text-sm font-bold text-anhanga-yellow">{formatShowDates(show.dates)}</p>
              <h3 className="mt-3 text-3xl font-black leading-none">{show.artist}</h3>
              <p className="mt-3 mb-6 flex items-start gap-2 text-sm text-blue-100">
                <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {show.venue}
              </p>
              {show.href ? (
                <Link to={show.href} className={CTA_CLASS} data-tracking={`agenda-shows-${show.id}`}>
                  Ver página do evento <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <button
                  type="button"
                  className={CTA_CLASS}
                  data-tracking={`agenda-shows-${show.id}`}
                  aria-label={`Planejar ida: ${show.artist}`}
                  onClick={() => openContactModal(buildShowContact(show))}
                >
                  Planejar ida <ArrowRight size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <p className="mt-6 text-sm text-zinc-500">
        Datas e locais podem mudar. Confirme na bilheteria oficial antes de comprar. A Anhangá não tem vínculo com os
        artistas nem com os organizadores.
      </p>
    </div>
  </section>
);

export default ShowsAgenda;
