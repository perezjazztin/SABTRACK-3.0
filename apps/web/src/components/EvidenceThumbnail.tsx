'use client';

import { useState } from 'react';
import { ImageOff } from 'lucide-react';

export function EvidenceThumbnail({ src, alt, onLoad, onError }: {
  src: string;
  alt: string;
  onLoad?: () => void;
  onError?: () => void;
}) {
  const [failedSrc, setFailedSrc] = useState('');
  if (src === failedSrc) {
    return (
      <span className="grid h-full w-full place-items-center bg-slate-100 text-slate-500" role="img" aria-label="Evidence photo unavailable">
        <ImageOff className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }

  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} crossOrigin="use-credentials" onLoad={onLoad}
    onError={() => { setFailedSrc(src); onError?.(); }}
    className="h-full w-full object-cover transition-transform group-hover:scale-105" />;
}
