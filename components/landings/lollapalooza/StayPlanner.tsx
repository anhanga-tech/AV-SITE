import React, { useState } from 'react';
import { ArrowRight, BedDouble, TrainFront } from 'lucide-react';
import { buildLollaStayContact, LOLLA_2027_DAYS } from '../../../lib/lollapalooza';
import { openContactModal } from '../../../utils/contactForm';
import { STAY_SECTION_ID } from './constants';

const LABEL_CLASS = 'block text-xs font-black text-anhanga-yellow uppercase tracking-[0.15em]';

const StayPlanner: React.FC = () => {
  const [days, setDays] = useState<string[]>([]);
  const [originCity, setOriginCity] = useState('');

  const toggleDay = (date: string) =>
    setDays((current) => (current.includes(date) ? current.filter((day) => day !== date) : [...current, date]));

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    openContactModal(buildLollaStayContact(days, originCity));
  };

  return (
    <section
      id={STAY_SECTION_ID}
      className="relative scroll-mt-20 overflow-hidden bg-zinc-950 pt-24 pb-32"
      aria-labelledby="stay-heading"
    >
      <div className="container relative z-10 mx-auto px-4">
        <div className="grid items-center gap-16 lg:grid-cols-[1fr_minmax(400px,500px)]">
          <div>
            <h2
              id="stay-heading"
              className="mb-8 text-4xl font-black uppercase italic leading-[0.9] tracking-tighter text-white md:text-6xl lg:text-7xl"
            >
              Você no Lolla. <span className="text-anhanga-yellow">A gente com o hotel.</span>
            </h2>
            <p className="mb-10 max-w-xl text-lg font-medium leading-relaxed text-zinc-400 md:text-xl">
              Conte em quais dias você vai e de onde sai. Um consultor responde com opções de hospedagem para as suas datas.
            </p>
            <ul className="grid w-full max-w-lg gap-6">
              <li className="flex gap-4 border border-white/10 bg-white/[0.03] p-6">
                <span className="h-fit bg-anhanga-yellow p-3 text-black">
                  <TrainFront size={20} strokeWidth={3} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="mb-2 font-black uppercase tracking-wider text-white">Perto da Linha 9</h3>
                  <p className="text-sm font-medium leading-relaxed text-zinc-400">A estação Autódromo fica na Linha 9-Esmeralda. Isso pesa na escolha do bairro.</p>
                </div>
              </li>
              <li className="flex gap-4 border border-white/10 bg-white/[0.03] p-6">
                <span className="h-fit bg-anhanga-blue p-3 text-white">
                  <BedDouble size={20} strokeWidth={3} aria-hidden="true" />
                </span>
                <div>
                  <h3 className="mb-2 font-black uppercase tracking-wider text-white">Noites certas</h3>
                  <p className="text-sm font-medium leading-relaxed text-zinc-400">O festival termina de madrugada. A reserva precisa incluir a noite do último show que você vai ver.</p>
                </div>
              </li>
            </ul>
          </div>

          <div className="relative">
            <div className="absolute -left-6 -top-6 size-24 border-l-2 border-t-2 border-anhanga-yellow opacity-50" aria-hidden="true" />
            <div className="absolute -bottom-6 -right-6 size-24 border-b-2 border-r-2 border-anhanga-blue opacity-50" aria-hidden="true" />
            <form
              onSubmit={handleSubmit}
              className="relative z-10 space-y-8 border border-white/10 bg-anhanga-darkBlue/50 p-8 ring-1 ring-white/5 backdrop-blur-xl md:p-10"
            >
              <fieldset className="space-y-3">
                <legend className={LABEL_CLASS}>Em quais dias você vai?</legend>
                {LOLLA_2027_DAYS.map(({ date, label }) => (
                  <label key={date} className="flex min-h-11 cursor-pointer items-center gap-3 border-l-2 border-white/10 bg-anhanga-darkBlue/80 px-6 py-3 text-base text-white">
                    <input
                      type="checkbox"
                      checked={days.includes(date)}
                      onChange={() => toggleDay(date)}
                      className="size-5 accent-anhanga-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-yellow"
                    />
                    {label}
                  </label>
                ))}
              </fieldset>

              <div className="space-y-2">
                <label htmlFor="lolla-stay-origin" className={LABEL_CLASS}>De qual cidade você sai?</label>
                <input
                  id="lolla-stay-origin"
                  type="text"
                  maxLength={120}
                  value={originCity}
                  onChange={(event) => setOriginCity(event.target.value)}
                  className="w-full border-l-2 border-white/10 bg-anhanga-darkBlue/80 px-6 py-4 text-base text-white placeholder-white/60 transition duration-300 focus:border-anhanga-yellow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-yellow"
                  placeholder="Ex.: Curitiba (opcional)"
                />
              </div>

              <button
                type="submit"
                data-tracking="planner-lolla-submit"
                className="group flex w-full items-center justify-center gap-3 bg-anhanga-yellow px-8 py-5 text-sm font-black uppercase text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Falar com um consultor
                <ArrowRight size={18} className="transition-transform duration-300 group-hover:translate-x-2" aria-hidden="true" />
              </button>
              <p className="text-xs leading-relaxed text-zinc-400">
                No próximo passo a gente pede seu nome e WhatsApp. Ingresso e transporte não inclusos.
              </p>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};

export default StayPlanner;
