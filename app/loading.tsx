import { BbvaLogo } from "@/components/BbvaLogo";

export default function Loading() {
  return (
    <main className="boot-screen" aria-label="Loading SpecBuilder">
      <BbvaLogo />
      <div className="skeleton-line skeleton-line--wide" />
      <div className="skeleton-line" />
      <span>Preparing your requirements workspace…</span>
    </main>
  );
}
