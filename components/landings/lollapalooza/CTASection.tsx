import React from 'react';
import Button from './Button';
import useIntersectionObserver from './hooks/useIntersectionObserver';
import { STAY_CTA_LABEL, STAY_SECTION_ID } from './constants';

const CTASection: React.FC = () => {
  const { elementRef, isVisible } = useIntersectionObserver(0.2);

  return (
    <section className="py-24 bg-anhanga-blue relative overflow-hidden" ref={elementRef}>
      {/* Background patterns */}
      <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)', backgroundSize: '30px 30px' }}></div>
      
      <div className={`container mx-auto px-4 text-center relative z-10 animate-on-scroll ${isVisible ? 'is-visible' : ''}`}>
        <h2 className="text-4xl md:text-5xl font-black text-white mb-8 leading-tight">
          Já sabe em quais dias vai?
        </h2>
        <p className="text-xl text-blue-100 mb-10 max-w-2xl mx-auto">
          Fale com a gente e receba opções de hotel para o Lollapalooza de 19 a 21 de março.
        </p>
        
        <div className="flex flex-col items-center gap-8">
          <div className="w-full max-w-md mx-auto">
            <Button
              text={STAY_CTA_LABEL}
              href={`#${STAY_SECTION_ID}`}
              className="text-xl px-12 py-5 shadow-2xl w-full md:w-auto"
              dataTracking="footer-lolla-stay"
              id="btn-lolla-stay-footer"
            />
          </div>
        </div>
      </div>
    </section>
  );
};

export default CTASection;
