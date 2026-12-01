/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ReactNode } from "react";
import { OrlandoHero, OrlandoHeader } from "./OrlandoHero";
import { OrlandoFeatures } from "./OrlandoFeatures";
import { OrlandoParksGallery } from "./OrlandoParksGallery";
import { OrlandoItinerary } from "./OrlandoItinerary";
import { OrlandoFAQ } from "./OrlandoFAQ";
import { OrlandoFooter } from "./OrlandoFooter";

export const ORLANDO_MAIN_ID = "conteudo-principal";

interface OrlandoAppProps {
  /**
   * Conteúdo da página fora do estilo de caderno (bloco institucional e guias
   * do blog). Entra no mesmo <main>, depois do FAQ, e fora de `.landing-orlando`
   * porque o reset `.landing-orlando *` zeraria margens e paddings do Tailwind.
   */
  children?: ReactNode;
}

/*
  Estrutura de landmarks (auditoria 01/12, P2): cabeçalho, um único <main> com
  todo o conteúdo (hero, destaques, parques, roteiro, FAQ e o que vier em
  children) e o rodapé por último. O <main> recebe foco programático
  (tabIndex -1) para o atalho "Pular para o conteúdo".
*/
function OrlandoApp({ children }: OrlandoAppProps) {
  return (
    <>
      <div className="landing-orlando">
        <svg className="grain-overlay" aria-hidden="true">
          <filter id="noiseFilter">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.65"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#noiseFilter)" />
        </svg>
        <OrlandoHeader />
      </div>
      <main id={ORLANDO_MAIN_ID} tabIndex={-1} className="focus:outline-none">
        <div className="landing-orlando">
          <OrlandoHero />
          <OrlandoFeatures />
          <OrlandoParksGallery />
          <OrlandoItinerary />
          <OrlandoFAQ />
        </div>
        {children}
      </main>
      <div className="landing-orlando">
        <OrlandoFooter />
      </div>
    </>
  );
}

export default OrlandoApp;
