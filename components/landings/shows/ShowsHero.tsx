import React, { useEffect, useRef, useState } from 'react';
import { BedDouble, CalendarDays, MapPin, Pause, Play, Ticket } from 'lucide-react';
import Button from '../lollapalooza/Button';
import { getMediaUrl } from '../../../data/mediaConfig';
import { AGENDA_SECTION_ID, PLANNER_CTA_LABEL, PLANNER_SECTION_ID } from './content';

function playVideo(video: HTMLVideoElement | null): void {
  if (!video) return;
  // O React não escreve `muted` no HTML, e sem ele o navegador bloqueia a reprodução.
  video.muted = true;
  video.play().catch(() => {
    // Bloqueio do navegador (economia de dados, por exemplo): o poster continua no lugar.
  });
}

const ShowsHero: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Sem o atributo autoPlay: quem pede menos movimento fica no poster. `preload="none"` só pede ao navegador para não baixar o vídeo.
  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) playVideo(videoRef.current);
  }, []);

  const toggleVideo = () => {
    if (isPlaying) videoRef.current?.pause();
    else playVideo(videoRef.current);
  };

  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden bg-anhanga-darkBlue" aria-label="Introdução: shows em São Paulo">
      <div className="absolute inset-0 z-0" aria-hidden="true">
        <video
          ref={videoRef}
          loop
          muted
          playsInline
          preload="none"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          className="w-full h-full object-cover object-center"
          poster={getMediaUrl('images/lollapalooza/hero/crowd-poster.jpg')}
        >
          <source src={getMediaUrl('videos/lollapalooza/hero/crowd-background.mp4')} type="video/mp4" />
        </video>
        <div className="absolute inset-0 bg-anhanga-darkBlue/70 mix-blend-multiply" />
        <div className="absolute inset-0 bg-gradient-to-t from-anhanga-darkBlue via-transparent to-anhanga-darkBlue/80" />
      </div>

      <div className="relative z-10 container mx-auto px-4 text-center text-white pt-28 pb-16">
        <div className="inline-flex flex-col sm:flex-row items-center gap-2 sm:gap-4 mb-6 md:mb-8 animate-fade-in">
          <span className="py-1.5 px-4 rounded-full bg-anhanga-yellow text-anhanga-darkBlue font-black text-xs md:text-sm uppercase tracking-widest flex items-center gap-2 shadow-[0_0_15px_rgba(255,214,0,0.5)]">
            <BedDouble size={14} strokeWidth={3} aria-hidden="true" /> Hospedagem + transporte
          </span>
          <span className="py-1.5 px-4 rounded-full bg-white/10 backdrop-blur-md text-white font-bold text-xs md:text-sm uppercase tracking-widest flex items-center gap-2 border border-white/20">
            <MapPin size={14} aria-hidden="true" /> São Paulo - SP
          </span>
        </div>

        <h1 className="mb-6 md:mb-8 max-w-5xl mx-auto">
          <span className="block text-4xl sm:text-6xl md:text-7xl font-black leading-[0.95] tracking-tight drop-shadow-2xl mb-4 md:mb-6">
            Shows em São Paulo
          </span>{' '}
          <span className="inline text-xl sm:text-3xl md:text-5xl font-bold leading-snug md:leading-snug bg-white text-anhanga-darkBlue px-2 sm:px-4 py-1 rounded-sm shadow-xl box-decoration-clone">
            com hotel e transporte resolvidos
          </span>
        </h1>

        <p className="text-base sm:text-lg md:text-xl mb-8 md:mb-10 max-w-2xl mx-auto text-zinc-200 font-medium drop-shadow-md leading-relaxed px-2">
          Você garante o ingresso e curte o show. A gente cuida de onde ficar, de como chegar e de como voltar.
        </p>

        <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
          <Button
            text={PLANNER_CTA_LABEL}
            href={`#${PLANNER_SECTION_ID}`}
            className="w-full sm:w-auto text-sm sm:text-lg px-6 py-3 sm:px-8 sm:py-4"
            dataTracking="hero-shows-planner"
            id="btn-shows-planner-hero"
          />
          <a
            href={`#${AGENDA_SECTION_ID}`}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-3 sm:px-8 sm:py-4 rounded-full border-2 border-white text-white font-bold text-sm sm:text-lg uppercase tracking-wide transition duration-300 hover:bg-white hover:text-anhanga-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-yellow"
            data-tracking="hero-shows-agenda"
          >
            <CalendarDays size={24} aria-hidden="true" /> Ver agenda
          </a>
        </div>

        <p className="mt-6 md:mt-8 flex items-center justify-center gap-2 text-xs md:text-sm text-zinc-300 font-medium">
          <Ticket size={14} className="text-anhanga-yellow shrink-0" aria-hidden="true" />
          Ingresso não incluso: compre na bilheteria oficial do evento.
        </p>
      </div>

      <button
        type="button"
        onClick={toggleVideo}
        className="absolute bottom-6 left-4 z-10 inline-flex size-11 items-center justify-center rounded-full border border-white/40 bg-anhanga-darkBlue/80 text-white transition-colors hover:bg-anhanga-darkBlue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-anhanga-yellow md:left-8"
        aria-label={isPlaying ? 'Pausar vídeo de fundo' : 'Reproduzir vídeo de fundo'}
      >
        {isPlaying ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
      </button>
    </section>
  );
};

export default ShowsHero;
