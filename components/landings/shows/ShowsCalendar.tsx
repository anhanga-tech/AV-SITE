import React from 'react';
import { Link } from 'react-router-dom';
import { buildShowContact, formatShowDays, groupShowsByMonth, type Show } from '../../../lib/shows';
import { openContactModal } from '../../../utils/contactForm';

const ACTION_CLASS =
  'inline-flex min-h-11 shrink-0 items-center rounded-full border-2 border-anhanga-blue px-4 text-sm font-bold text-anhanga-blue transition-colors hover:bg-anhanga-blue hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-blue';

const ShowsCalendar: React.FC<{ shows: Show[] }> = ({ shows }) => (
  <div className="mt-16">
    <h3 className="text-2xl md:text-4xl font-black leading-tight text-zinc-900">Calendário de shows, mês a mês</h3>
    <div className="mt-8 gap-12 lg:columns-2">
      {groupShowsByMonth(shows).map((month) => (
        <div key={month.id} className="mb-10 break-inside-avoid">
          <h4 className="border-b-2 border-anhanga-yellow pb-2 text-lg font-black text-anhanga-darkBlue first-letter:uppercase">
            {month.label}
          </h4>
          <ul className="divide-y divide-zinc-200">
            {month.shows.map((show) => (
              <li key={show.id} data-testid="calendar-show" className="flex items-center gap-4 py-3">
                <div className="min-w-0 grow">
                  <p className="font-bold leading-snug text-zinc-900">{show.artist}</p>
                  <p className="mt-0.5 text-sm text-zinc-600">
                    <span className="font-bold text-anhanga-blue">
                      {show.dates.length > 1 ? 'Dias' : 'Dia'} {formatShowDays(show.dates)}
                    </span>
                    {' · '}
                    {show.venue}
                  </p>
                </div>
                {show.href ? (
                  <Link
                    to={show.href}
                    className={ACTION_CLASS}
                    aria-label={`Ver página: ${show.artist}`}
                    data-tracking={`calendario-shows-${show.id}`}
                  >
                    Ver página
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={ACTION_CLASS}
                    aria-label={`Planejar: ${show.artist}, ${formatShowDays(show.dates)} de ${month.label}`}
                    data-tracking={`calendario-shows-${show.id}`}
                    onClick={() => openContactModal(buildShowContact({ ...show, when: month.label }))}
                  >
                    Planejar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  </div>
);

export default ShowsCalendar;
