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
  // A falha vale só enquanto a mesma URL está em uso: qualquer troca de foto tenta de novo,
  // inclusive ao voltar para uma URL que já falhou.
  const [photo, setPhoto] = useState({ url: photoUrl, failed: false });
  if (photo.url !== photoUrl) {
    setPhoto({ url: photoUrl, failed: false });
  }

  // Memoize initials to avoid re-calculating during carousel transitions
  const initials = useMemo(() => getInitials(name), [name]);

  if (!photoUrl || photo.failed) {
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
      onError={() => setPhoto({ url: photoUrl, failed: true })}
    />
  );
});

ReviewAvatar.displayName = 'ReviewAvatar';
