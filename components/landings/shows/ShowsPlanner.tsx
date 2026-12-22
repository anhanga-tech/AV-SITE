import React, { useState } from 'react';
import { ArrowRight, BedDouble, TrainFront } from 'lucide-react';
import { buildShowContact, formatShowDates, type Show } from '../../../lib/shows';
import { openContactModal } from '../../../utils/contactForm';
import { PLANNER_SECTION_ID } from './content';

const OTHER_SHOW = 'outro';

const LABEL_CLASS = 'block text-xs font-black text-anhanga-yellow uppercase tracking-[0.15em]';
const FIELD_CLASS =
  'w-full bg-anhanga-darkBlue/80 border-l-2 border-white/10 px-6 py-4 text-base text-white placeholder-white/60 transition duration-300 focus:border-anhanga-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-anhanga-yellow focus-visible:outline-offset-2';

const ShowsPlanner: React.FC<{ shows: Show[] }> = ({ shows }) => {
  const [showId, setShowId] = useState(shows.length > 0 ? '' : OTHER_SHOW);
  const [otherShow, setOtherShow] = useState('');
  const [originCity, setOriginCity] = useState('');

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const listed = shows.find((show) => show.id === showId);
    const other = otherShow.trim();
    openContactModal(buildShowContact(listed ?? (other ? { artist: other } : null), originCity));
  };

  return (
    <section
      id={PLANNER_SECTION_ID}
      className="relative scroll-mt-20 bg-zinc-950 pt-24 pb-32 overflow-hidden"
      aria-labelledby="planner-heading"
    >
      <div className="container mx-auto px-4 relative z-10">
        <div className="grid gap-16 lg:grid-cols-[1fr_minmax(400px,500px)] items-center">
          <div>
            <h2
              id="planner-heading"
              className="text-4xl md:text-6xl lg:text-7xl font-black text-white leading-[0.9] uppercase italic tracking-tighter mb-8"
            >
              Você com o ingresso. <span className="text-anhanga-yellow">A gente com o hotel.</span>
            </h2>
            <p className="text-lg md:text-xl text-zinc-400 font-medium leading-relaxed max-w-xl mb-10">
              Conte qual é o show e de onde você sai. Um consultor responde com opções de hospedagem.
            </p>
            <ul className="grid gap-6 w-full max-w-lg">
              <li className="flex gap-4 p-6 bg-white/[0.03] border border-white/10">
                <span className="bg-anhanga-yellow text-black p-3 h-fit">
                  <BedDouble size={20} strokeWidth={3} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-black text-white uppercase tracking-wider mb-2">Hospedagem</h3>
                  <p className="text-sm text-zinc-400 leading-relaxed font-medium">Bem localizada para o palco do seu show.</p>
                </div>
              </li>
              <li className="flex gap-4 p-6 bg-white/[0.03] border border-white/10">
                <span className="bg-anhanga-blue text-white p-3 h-fit">
                  <TrainFront size={20} strokeWidth={3} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-black text-white uppercase tracking-wider mb-2">Localização</h3>
                  <p className="text-sm text-zinc-400 leading-relaxed font-medium">Sugestões de bairro de acordo com o palco e a estação mais próxima.</p>
                </div>
              </li>
            </ul>
          </div>

          <div className="relative">
            <div className="absolute -top-6 -left-6 size-24 border-t-2 border-l-2 border-anhanga-yellow opacity-50" aria-hidden="true" />
            <div className="absolute -bottom-6 -right-6 size-24 border-b-2 border-r-2 border-anhanga-blue opacity-50" aria-hidden="true" />
            <form
              onSubmit={handleSubmit}
              className="relative z-10 space-y-8 bg-anhanga-darkBlue/50 backdrop-blur-xl border border-white/10 ring-1 ring-white/5 p-8 md:p-10"
            >
              <div className="space-y-2">
                <label htmlFor="shows-planner-show" className={LABEL_CLASS}>Qual show você vai ver?</label>
                <select
                  id="shows-planner-show"
                  required
                  value={showId}
                  onChange={(event) => setShowId(event.target.value)}
                  className={`${FIELD_CLASS} [&>option]:bg-anhanga-darkBlue`}
                >
                  <option value="" disabled>Escolha um show</option>
                  {shows.map((show) => (
                    <option key={show.id} value={show.id}>{`${show.artist} (${formatShowDates(show.dates)})`}</option>
                  ))}
                  <option value={OTHER_SHOW}>Outro show</option>
                </select>
              </div>

              {showId === OTHER_SHOW ? (
                <div className="space-y-2">
                  <label htmlFor="shows-planner-other" className={LABEL_CLASS}>Conte qual é o show</label>
                  <input
                    id="shows-planner-other"
                    type="text"
                    required
                    maxLength={120}
                    value={otherShow}
                    onChange={(event) => setOtherShow(event.target.value)}
                    className={FIELD_CLASS}
                    placeholder="Artista e data, se souber"
                  />
                </div>
              ) : null}

              <div className="space-y-2">
                <label htmlFor="shows-planner-origin" className={LABEL_CLASS}>De qual cidade você sai?</label>
                <input
                  id="shows-planner-origin"
                  type="text"
                  maxLength={120}
                  value={originCity}
                  onChange={(event) => setOriginCity(event.target.value)}
                  className={FIELD_CLASS}
                  placeholder="Ex.: Curitiba (opcional)"
                />
              </div>

              <button
                type="submit"
                data-tracking="planner-shows-submit"
                className="group flex w-full items-center justify-center gap-3 bg-anhanga-yellow px-8 py-5 text-sm font-black uppercase text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Falar com um consultor
                <ArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-2" aria-hidden="true" />
              </button>
              <p className="text-xs text-zinc-400 leading-relaxed">
                No próximo passo a gente pede seu nome e WhatsApp. Ingresso e transporte não inclusos.
              </p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ShowsPlanner;
