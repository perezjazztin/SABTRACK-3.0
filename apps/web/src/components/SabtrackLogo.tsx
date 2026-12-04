import Image from 'next/image';
import { SABTRACK_ICON, SABTRACK_TRANSPARENT_ICON } from '@/lib/branding';

// The adjacent wordmark or parent link supplies the accessible brand name.
export function SabtrackLogo({ className = '', transparent = false }: { className?: string; transparent?: boolean }) {
  return (
    <Image
      src={transparent ? SABTRACK_TRANSPARENT_ICON : SABTRACK_ICON}
      alt=""
      width={512}
      height={512}
      unoptimized
      className={`block object-contain ${transparent ? 'h-full w-full' : 'h-[84%] w-[84%]'} ${className}`}
    />
  );
}
