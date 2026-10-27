import Image from "next/image";

/** User-supplied transparent wordmark, preserved without recoloring or redrawing. */
export function BbvaLogo({ className = "" }: { className?: string }) {
  return (
    <Image
      className={`bbva-logo ${className}`}
      src="/bbva-wordmark.png"
      alt="BBVA"
      width={3840}
      height={1151}
      unoptimized
      priority
    />
  );
}
