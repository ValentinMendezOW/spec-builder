export default function Loading() {
  return (
    <main className="boot-screen" aria-label="Loading SpecBuilder">
      <div className="boot-mark" aria-hidden="true">
        S
      </div>
      <div className="skeleton-line skeleton-line--wide" />
      <div className="skeleton-line" />
      <span>Preparing your requirements workspace…</span>
    </main>
  );
}
