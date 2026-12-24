import { m } from 'framer-motion';
import { ArrowRight } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { fadeUp } from './constants';

const GUIDES = [
    {
        to: '/blog/viagem-corporativa-para-pequenas-empresas-guia-completo/',
        label: 'Como premiar a equipe com viagem',
    },
    {
        to: '/corporativo/aprovacao-de-viagens/',
        label: 'Como organizar a aprovação de viagens',
    },
] as const;

export function CorpIncentive() {
    return (
        <section aria-labelledby="corp-incentive-heading" className="py-24 bg-anhanga-light">
            <m.div
                variants={fadeUp}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.2 }}
                custom={0}
                className="container mx-auto px-6 max-w-5xl grid md:grid-cols-2 gap-8 md:gap-14 items-start"
            >
                <h2 id="corp-incentive-heading" className="text-4xl md:text-5xl font-black text-anhanga-dark leading-tight text-balance">
                    Viagem de incentivo <br />
                    <span className="text-anhanga-actionInk">para quem superou a meta.</span>
                </h2>

                <div className="text-zinc-600 font-medium text-lg leading-relaxed">
                    <p className="mb-4">
                        Três noites em Bonito, com flutuação no rio e um jantar caprichado, rendem mais assunto
                        do que uma semana num resort sem programação.
                    </p>
                    <p className="mb-8">
                        A gente parte do motivo do prêmio, do tamanho do grupo e de quanto você quer investir.
                        O roteiro nasce daí.
                    </p>
                    <ul className="space-y-2">
                        {GUIDES.map(({ to, label }) => (
                            <li key={to}>
                                <Link
                                    to={to}
                                    className="inline-flex items-center gap-2 min-h-11 text-base font-bold text-anhanga-actionInk hover:underline rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-action"
                                >
                                    {label}
                                    <ArrowRight aria-hidden="true" className="size-4 shrink-0" weight="bold" />
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </m.div>
        </section>
    );
}
