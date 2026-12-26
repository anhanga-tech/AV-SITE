import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { hasAnalyticsOptOut } from '@/lib/analytics-opt-out';
import { hasRegisteredAdsConsent } from '@/lib/consent';
import { closePreferences, savePreferences } from '@/lib/cookie-banner-visibility';

interface CategoryProps {
  title: string;
  description: string;
  /** Recebe o id da descrição, para o controle apontar para ela. */
  control: (descriptionId: string) => ReactNode;
}

const Category = ({ title, description, control }: CategoryProps) => {
  const descriptionId = useId();
  return (
    <li className="py-3">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-base font-semibold">
        {title}
        {control(descriptionId)}
      </label>
      <p id={descriptionId} className="text-sm leading-relaxed text-zinc-200">{description}</p>
    </li>
  );
};

const checkboxClass = 'size-6 shrink-0 cursor-pointer accent-anhanga-yellow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white';

/** Categorias do painel "Gerenciar cookies". Só monta no cliente, então pode ler a escolha salva. */
export const CookiePreferences = ({ buttonClass }: { buttonClass: string }) => {
  const [analytics, setAnalytics] = useState(() => !hasAnalyticsOptOut());
  const [ads, setAds] = useState(hasRegisteredAdsConsent);
  const formRef = useRef<HTMLFormElement>(null);

  // Vindo do aviso, o botão que abriu o painel some e o foco cai no body. Vindo do rodapé,
  // o foco ainda está no link: o banner o lê para devolvê-lo ao fechar.
  useEffect(() => {
    if (document.activeElement === document.body) formRef.current?.focus();
  }, []);

  const save = (event: FormEvent) => {
    event.preventDefault();
    savePreferences({ ads, analytics });
  };

  return (
    <form ref={formRef} tabIndex={-1} aria-label="Categorias de cookies" onSubmit={save} className="mt-3 outline-none">
      <ul className="divide-y divide-white/15 border-y border-white/15">
        <Category
          title="Essenciais"
          description="Fazem o site e os formulários funcionarem."
          control={(id) => (
            <input type="checkbox" checked disabled aria-describedby={id} className="size-6 shrink-0 accent-anhanga-yellow" />
          )}
        />
        <Category
          title="Medição de audiência"
          description="Mostra quais páginas são visitadas, para melhorarmos o site. Mesmo se você desligar, estatísticas da Cloudflare, uma delas com cookie, continuam ativas."
          control={(id) => (
            <input
              type="checkbox"
              checked={analytics}
              onChange={(event) => setAnalytics(event.target.checked)}
              aria-describedby={id}
              className={checkboxClass}
            />
          )}
        />
        <Category
          title="Anúncios personalizados"
          description="Personaliza anúncios de viagens e mede o resultado das campanhas."
          control={(id) => (
            <input
              type="checkbox"
              checked={ads}
              onChange={(event) => setAds(event.target.checked)}
              aria-describedby={id}
              className={checkboxClass}
            />
          )}
        />
      </ul>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button type="button" onClick={() => savePreferences({ ads: false, analytics: false })} className={buttonClass}>
          Recusar tudo
        </button>
        <button type="submit" className={buttonClass}>
          Salvar escolhas
        </button>
      </div>
      <button
        type="button"
        onClick={closePreferences}
        className="mt-2 min-h-11 w-full text-sm underline underline-offset-2 hover:text-anhanga-yellow"
      >
        Voltar sem alterar
      </button>
    </form>
  );
};
