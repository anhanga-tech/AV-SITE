import React, { useState, memo, useMemo } from 'react';
import { getInitials } from '../../data/reviewsAdapter';

interface ReviewAvatarProps {
  name: string;
  photoUrl: string | null;
  size?: number;
  className?: string;
}

/**
 * ReviewAvatar Component - Optimized with React.memo
 *
 * PERFORMANCE WIN: Prevents unnecessary re-renders when the parent (Testimonials)
 * carousel cycles through slides.
 */
export const ReviewAvatar: React.FC<ReviewAvatarProps> = memo(({
  name,
  photoUrl,
  size = 88,
  className = '',
}) => {
  // Guarda qual URL falhou, não só "houve erro": trocar a foto volta a exibir a imagem
  // sem precisar sincronizar estado durante o render.
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);

  // Memoize initials to avoid re-calculating during carousel transitions
  const initials = useMemo(() => getInitials(name), [name]);

  if (!photoUrl || failedPhotoUrl === photoUrl) {
    return (
      <div
        className={`rounded-full flex items-center justify-center text-white font-bold shrink-0 ${className}`}
        style={{
          width: size,
          height: size,
          background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
          fontSize: size * 0.35,
        }}
        aria-hidden="true"
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={photoUrl}
      alt={name}
      width={size}
      height={size}
      // O mural sai no HTML da primeira resposta (#1971), abaixo da dobra: sem lazy,
      // os avatares competiriam com os recursos do topo da home.
      loading="lazy"
      decoding="async"
      className={`rounded-full object-cover shrink-0 ${className}`}
      onError={() => setFailedPhotoUrl(photoUrl)}
    />
  );
});

ReviewAvatar.displayName = 'ReviewAvatar';
