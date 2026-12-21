import React, { useSyncExternalStore } from 'react';

interface ClientOnlyProps {
  children: React.ReactNode;
  /** Sai no HTML do prerender e na primeira passada do cliente, para a hidratação bater. */
  fallback?: React.ReactNode;
}

const subscribe = () => () => {};

export const ClientOnly: React.FC<ClientOnlyProps> = ({ children, fallback = null }) => {
  const isMounted = useSyncExternalStore(subscribe, () => true, () => false);

  if (!isMounted) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
};
