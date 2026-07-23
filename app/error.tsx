"use client";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <main className="error-screen">
      <div className="empty-icon" aria-hidden="true">
        !
      </div>
      <p className="eyebrow">Workspace unavailable</p>
      <h1>We couldn’t open SpecBuilder</h1>
      <p>Your work is safe. Try loading the workspace again.</p>
      <button className="button button--primary" type="button" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
