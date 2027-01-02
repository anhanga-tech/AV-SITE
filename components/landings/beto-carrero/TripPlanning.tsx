import React from 'react';
import { Link } from 'react-router-dom';
import Button from './Button';
import SectionTitle from './SectionTitle';
import { BETO_AGE_RULES, BETO_PRICES_CHECKED_AT, BETO_TICKET_PRICES } from './betoTicketPrices';

const CARD_CLASS = 'rounded-3xl border-4 border-fun-dark bg-white p-6 shadow-hard md:p-8';
const HEADING_CLASS = 'mb-4 font-sans text-2xl font-bold text-fun-dark';
const LINK_CLASS =
  'font-bold text-fun-blue underline underline-offset-4 hover:text-fun-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fun-blue';

const TripPlanning: React.FC = () => (
  <section className="relative bg-white py-24">
    <div className="container mx-auto max-w-6xl px-4">
      <SectionTitle
        title="Quanto custa e quando ir"
        subtitle="O ingresso muda com a data. Escolha o mês antes de comprar o voo."
      />

      <div className="mt-12 grid items-start gap-8 lg:grid-cols-5">
        <div className={`${CARD_CLASS} lg:col-span-3`}>
          <h3 className={HEADING_CLASS}>Ingresso do parque em 2027</h3>
          <table className="w-full text-left text-base text-fun-dark md:text-lg">
            <thead>
              <tr className="border-b-2 border-fun-dark">
                <th scope="col" className="py-2 pr-3 font-bold">Data</th>
                <th scope="col" className="px-2 py-2 font-bold">1 dia</th>
                <th scope="col" className="py-2 pl-2 font-bold">2 dias</th>
              </tr>
            </thead>
            <tbody>
              {BETO_TICKET_PRICES.map((price) => (
                <tr key={price.date} className="border-b border-zinc-200 last:border-0">
                  <th scope="row" className="py-3 pr-3 font-medium">{price.date}</th>
                  <td className="whitespace-nowrap px-2 py-3 tabular-nums">{price.oneDay}</td>
                  <td className="whitespace-nowrap py-3 pl-2 tabular-nums">{price.twoDays}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-sm leading-relaxed text-zinc-600">
            Preço por pessoa do ingresso comum, para compra antecipada, no site do parque em {BETO_PRICES_CHECKED_AT}. No dia
            da visita, a bilheteria cobra mais. O valor muda por lote e é confirmado na sua proposta.
          </p>
          <p className="mt-4">
            <Link to="/blog/quanto-custa-beto-carrero-world-2026/" className={LINK_CLASS}>
              Ver as 13 datas, a meia-entrada e as filas
            </Link>
          </p>
          <div className="mt-6 border-t border-zinc-200 pt-6">
            <p className="mb-4 text-lg leading-relaxed text-fun-dark">
              <strong>Já tem hotel e transporte?</strong> A gente também vende só o ingresso.
            </p>
            <Button text="Quero só o ingresso" variant="outline" dataTracking="ingresso-betocarrero" />
          </div>
        </div>

        <div className={`${CARD_CLASS} lg:col-span-2`}>
          <h3 className={HEADING_CLASS}>Quem paga</h3>
          <dl className="space-y-4 text-base text-fun-dark md:text-lg">
            {BETO_AGE_RULES.map((item) => (
              <div key={item.age}>
                <dt className="font-bold">{item.age}</dt>
                <dd className="text-zinc-700">{item.rule}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-3">
        <div>
          <h3 className={HEADING_CLASS}>Quantos dias</h3>
          <p className="text-lg leading-relaxed text-zinc-700">
            Dois dias de parque e uma viagem de 3 a 4 dias. O segundo dia custa metade do primeiro e pode ser usado em até
            7 dias.
          </p>
        </div>
        <div>
          <h3 className={HEADING_CLASS}>Melhor época</h3>
          <p className="text-lg leading-relaxed text-zinc-700">
            Maio e junho, fora de feriado. Em algumas terças e quartas da baixa temporada não há ingresso à venda, e a
            gente confere isso antes de emitir o voo.
          </p>
        </div>
        <div>
          <h3 className={HEADING_CLASS}>Onde ficar</h3>
          <p className="text-lg leading-relaxed text-zinc-700">
            Penha para quem vai só ao parque. Balneário Camboriú para quem quer praia e vida noturna e aceita 40 a 50
            minutos de carro.{' '}
            <Link to="/blog/onde-fica-beto-carrero-como-chegar/" className={LINK_CLASS}>
              Veja como chegar
            </Link>
          </p>
        </div>
      </div>
    </div>
  </section>
);

export default TripPlanning;
