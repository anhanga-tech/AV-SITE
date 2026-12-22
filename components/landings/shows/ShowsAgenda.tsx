import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import { buildShowContact, formatShowDates, type Show } from '../../../lib/shows';
import { openContactModal } from '../../../utils/contactForm';
import { AGENDA_SECTION_ID } from './content';
import ShowsCalendar from './ShowsCalendar';

const CTA_CLASS =
  'inline-flex self-start min-h-11 items-center justify-center gap-2 rounded-full bg-anhanga-yellow px-6 py-3 text-sm font-bold uppercase tracking-wide text-anhanga-darkBlue transition-colors hover:bg-anhanga-yellowHover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-yellow';

/**
 * O show mais próximo ganha o bloco maior e o último estica para fechar a grade. A agenda encolhe
 * a cada show que passa, então o desenho sai da quantidade de cards, sem buraco.
 */
function getTileClass(index: number, total: number): string {
  const isLast = index === total - 1;
  if (index === 0) {
    if (total === 1) return 'md:col-span-2 lg:col-span-3 lg:min-h-[420px]';
    if (total === 2) return 'md:col-span-2 lg:col-span-2 lg:min-h-[420px]';
    return 'md:min-h-[480px] md:col-span-2 lg:row-span-2';
  }
  // Tablet (2 colunas): o primeiro ocupa a linha inteira; sobra ímpar deixa o último sozinho.
  const tablet = isLast && (total - 1) % 2 === 1 ? 'md:col-span-2' : '';
  // Desktop (3 colunas): depois do bloco 2x2 e dos dois cards ao lado, linhas de três.
  const rest = total - 3;
  let desktop = 'lg:col-span-1';
  if (isLast && rest > 0 && rest % 3 === 1) desktop = 'lg:col-span-3';
  if (isLast && rest > 0 && rest % 3 === 2) desktop = 'lg:col-span-2';
  return `${tablet} ${desktop}`;
}

const CREDIT_LINK_CLASS = 'underline underline-offset-2 hover:text-zinc-800';

const PhotoCredits: React.FC<{ shows: Show[] }> = ({ shows }) => {
  const credited = shows.flatMap(({ id, artist, photo }) => (photo?.credit ? [{ id, artist, ...photo.credit }] : []));
  const illustrative = shows.filter(({ photo }) => photo?.illustrative).map(({ artist }) => artist);
  if (credited.length + illustrative.length === 0) return null;

  return (
    <p className="mt-3 text-xs leading-relaxed text-zinc-500">
      {credited.length > 0 ? 'Fotos, com recorte: ' : null}
      {credited.map(({ id, artist, author, sourceUrl, license, licenseUrl }, index) => (
        <React.Fragment key={id}>
          {index > 0 ? '; ' : ''}
          {artist}, por{' '}
          <a href={sourceUrl} className={CREDIT_LINK_CLASS}>{author}</a> (
          {licenseUrl ? <a href={licenseUrl} rel="license" className={CREDIT_LINK_CLASS}>{license}</a> : license})
        </React.Fragment>
      ))}
      {credited.length > 0 ? '. ' : null}
      {illustrative.length > 0 ? `Foto ilustrativa: ${illustrative.join(', ')}.` : null}
    </p>
  );
};

const ShowsAgenda: React.FC<{ shows: Show[] }> = ({ shows }) => {
  const featured = shows.filter((show) => show.featured);

  return (
    <section id={AGENDA_SECTION_ID} className="scroll-mt-24 bg-white py-20" aria-labelledby="agenda-heading">
      <div className="container mx-auto px-4">
        <h2 id="agenda-heading" className="max-w-3xl text-3xl md:text-5xl font-black leading-tight text-zinc-900">
          Qual show vai te trazer <span className="text-anhanga-blue">a São Paulo?</span>
        </h2>
        <p className="mt-4 mb-10 max-w-2xl text-lg text-zinc-600">
          {shows.length > 0
            ? 'Os destaques do que vem por aí e, logo abaixo, o calendário mês a mês. Se o seu show não está aqui, a gente planeja do mesmo jeito.'
            : 'A gente está escolhendo os próximos shows. Já tem um em mente? Conte qual é no formulário abaixo.'}
        </p>

        {featured.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3">
            {featured.map((show, index) => (
              <li
                key={show.id}
                data-testid="show-card"
                className={`group relative isolate flex min-h-[340px] flex-col justify-end overflow-hidden rounded-3xl p-6 text-white md:p-8 ${show.photo ? 'bg-black' : 'bg-anhanga-darkBlue'} ${getTileClass(index, featured.length)}`}
              >
                {show.photo ? (
                  <>
                    <img
                      src={show.photo.src}
                      srcSet={show.photo.srcSet}
                      sizes={index === 0 ? '(min-width: 1024px) 66vw, 100vw' : '(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw'}
                      alt={show.photo.alt}
                      width="1280"
                      height="800"
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-x-0 top-0 -z-10 h-4/5 w-full object-cover object-[50%_20%] transition-transform duration-700 motion-safe:group-hover:scale-105"
                    />
                    <div
                      className={`absolute inset-0 -z-10 bg-gradient-to-t from-black from-20% to-transparent ${index === 0 ? 'via-black/60 via-40% to-70%' : 'via-black/75 via-45%'}`}
                      aria-hidden="true"
                    />
                  </>
                ) : null}
                <p className="text-sm font-bold text-anhanga-yellow">{formatShowDates(show.dates)}</p>
                <h3 className={`mt-2 font-black leading-none ${index === 0 ? 'text-4xl md:text-6xl' : 'text-3xl'}`}>{show.artist}</h3>
                <p className="mt-3 mb-5 flex items-start gap-2 text-sm text-blue-100">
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

        {shows.length > 0 ? <ShowsCalendar shows={shows} /> : null}

        <p className="mt-6 text-sm text-zinc-500">
          Datas e locais podem mudar. Confirme na bilheteria oficial antes de comprar. A Anhangá não tem vínculo com os
          artistas nem com os organizadores.
        </p>
        <PhotoCredits shows={featured} />
      </div>
    </section>
  );
};

export default ShowsAgenda;
