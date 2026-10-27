"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { BbvaLogo } from "@/components/BbvaLogo";
import { setInterfaceLanguage } from "@/components/InterfaceLanguage";

type Locale = "en" | "es";
const marker = "bbva-demo-access";
const changeEvent = "bbva-demo-access-change";
const subscribeReady = () => () => undefined;
function subscribeAccess(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  window.addEventListener("storage", listener);
  window.addEventListener("specbuilder-interface-language-change", listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener(
      "specbuilder-interface-language-change",
      listener,
    );
  };
}
const AccessContext = createContext<{ logout: () => void } | null>(null);
const copy = {
  en: {
    language: "Interface language",
    eyebrow: "BBVA / Engineering workspace",
    lead: "Requirements and test review workspace.",
    signIn: "Enter the demonstration",
    explanation: "Use the sample account to explore this workspace.",
    username: "Username",
    password: "Password",
    submit: "Enter workspace",
    hint: "Demo account",
    sample: "Use simple for both fields.",
    disclaimer:
      "Demonstration only. This screen is not real authentication and does not protect the underlying APIs. Existing review roles and approval rules still apply.",
    error:
      "Use simple as both the username and password for this demonstration.",
    loading: "Preparing the demonstration…",
    session: "Demo session",
    accountMenu: "Account menu",
    logout: "Leave demo",
    logoutHint:
      "Leave this demonstration screen. Your projects, review role and language preference are kept.",
    footer: "AI drafts. Human decisions.",
  },
  es: {
    language: "Idioma de la interfaz",
    eyebrow: "BBVA / Espacio de ingeniería",
    lead: "Espacio de revisión de requisitos y pruebas.",
    signIn: "Entra a la demostración",
    explanation: "Usa la cuenta de ejemplo para explorar este espacio.",
    username: "Usuario",
    password: "Contraseña",
    submit: "Entrar al espacio",
    hint: "Cuenta de demostración",
    sample: "Usa simple en ambos campos.",
    disclaimer:
      "Solo demostración. Esta pantalla no es una autenticación real ni protege las API. Los roles de revisión y las reglas de aprobación siguen vigentes.",
    error: "Usa simple como usuario y contraseña de esta demostración.",
    loading: "Preparando la demostración…",
    session: "Sesión de demostración",
    accountMenu: "Menú de cuenta",
    logout: "Salir de la demo",
    logoutHint:
      "Sal de esta demostración. Se conservan tus proyectos, rol de revisión e idioma.",
    footer: "Borradores de IA. Decisiones humanas.",
  },
} satisfies Record<Locale, Record<string, string>>;

function preferenceKey(product: string) {
  return /spec/i.test(product)
    ? "specbuilder-interface-language"
    : "testplan-locale";
}
function storedLocale(key: string): Locale {
  try {
    return localStorage.getItem(key) === "es" ? "es" : "en";
  } catch {
    return "en";
  }
}
function hasAccessMarker(): boolean {
  return document.cookie
    .split(";")
    .some((cookie) => cookie.trim() === `${marker}=preview`);
}
function writeMarker(entered: boolean) {
  document.cookie = `${marker}=${entered ? "preview" : ""}; Path=/; SameSite=Lax${entered ? "" : "; Max-Age=0"}${location.protocol === "https:" ? "; Secure" : ""}`;
  window.dispatchEvent(new Event(changeEvent));
}

/** A visible demo-only screen. Server authorization and all APIs remain independent. */
export function DemoAccessGate({
  children,
  product,
}: {
  children: ReactNode;
  product: string;
}) {
  const ready = useSyncExternalStore(
    subscribeReady,
    () => true,
    () => false,
  );
  const entered = useSyncExternalStore(
    subscribeAccess,
    hasAccessMarker,
    () => false,
  );
  const preference = useSyncExternalStore(
    subscribeAccess,
    () => storedLocale(preferenceKey(product)),
    () => "en" as Locale,
  );
  const [chosenLocale, setLocale] = useState<Locale | null>(null);
  const locale = chosenLocale ?? preference;
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const usernameId = useId();
  const passwordId = useId();
  const errorId = useId();
  const hintId = useId();
  const c = copy[locale];
  useEffect(() => {
    if (!entered) document.documentElement.lang = locale;
  }, [entered, locale]);
  useEffect(() => {
    if (invalid) errorRef.current?.focus();
  }, [invalid]);
  function changeLocale(next: Locale) {
    setLocale(next);
    setInterfaceLanguage(next);
  }
  function logout() {
    writeMarker(false);
    setUsername("");
    setPassword("");
    setInvalid(false);
    setLocale(null);
  }
  if (!ready)
    return (
      <div className="bbva-demo-loading" role="status">
        {c.loading}
      </div>
    );
  if (entered)
    return (
      <AccessContext.Provider value={{ logout }}>
        {children}
      </AccessContext.Provider>
    );
  return (
    <main className="bbva-demo-access" data-testid="demo-access-screen">
      <section className="bbva-demo-access__brand" aria-label={product}>
        <BbvaLogo />
        <div className="bbva-demo-access__intro">
          <span className="bbva-demo-access__eyebrow">{c.eyebrow}</span>
          <h1>{product}</h1>
          <p>{c.lead}</p>
        </div>
        <p className="bbva-demo-access__footer">{c.footer}</p>
      </section>
      <section
        className="bbva-demo-access__content"
        aria-labelledby="demo-access-title"
      >
        <label className="bbva-demo-access__language">
          <span className="sr-only">{c.language}</span>
          <select
            aria-label={c.language}
            value={locale}
            onChange={(event) =>
              changeLocale(event.target.value === "es" ? "es" : "en")
            }
          >
            <option value="en">EN</option>
            <option value="es">ES</option>
          </select>
        </label>
        <div className="bbva-demo-access__form-wrap">
          <span className="bbva-demo-access__demo-label">{c.hint}</span>
          <h2 id="demo-access-title">{c.signIn}</h2>
          <p>{c.explanation}</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (username.trim() !== "simple" || password !== "simple") {
                setPassword("");
                setInvalid(true);
                requestAnimationFrame(() => errorRef.current?.focus());
                return;
              }
              writeMarker(true);
              setUsername("");
              setPassword("");
              setInvalid(false);
            }}
            aria-describedby={hintId}
            autoComplete="off"
          >
            <label htmlFor={usernameId}>{c.username}</label>
            <input
              id={usernameId}
              name="demo-user"
              value={username}
              required
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="none"
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(event) => {
                setUsername(event.target.value);
                setInvalid(false);
              }}
            />
            <label htmlFor={passwordId}>{c.password}</label>
            <input
              id={passwordId}
              name="demo-pass"
              type="password"
              value={password}
              required
              autoComplete="off"
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                setInvalid(false);
              }}
            />
            <small id={hintId}>{c.sample}</small>
            {invalid && (
              <p
                id={errorId}
                ref={errorRef}
                role="alert"
                tabIndex={-1}
                className="bbva-demo-access__error"
              >
                {c.error}
              </p>
            )}
            <button className="bbva-demo-access__submit" type="submit">
              {c.submit}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <p className="bbva-demo-access__disclaimer">{c.disclaimer}</p>
        </div>
      </section>
    </main>
  );
}

export function DemoSessionMenu({
  disabled = false,
  locale = "en",
}: {
  disabled?: boolean;
  locale?: Locale;
}) {
  const context = useContext(AccessContext);
  const menuRef = useRef<HTMLDetailsElement>(null);
  if (!context) return null;
  const c = copy[locale];
  return (
    <details
      className="bbva-demo-session"
      ref={menuRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        aria-label={c.accountMenu}
        title={c.accountMenu}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        onClick={(event) => {
          if (disabled) event.preventDefault();
        }}
        data-testid="demo-access-menu"
      >
        <span aria-hidden="true">⋯</span>
      </summary>
      <div className="bbva-demo-session__popover">
        <small>{c.session}</small>
        <button
          type="button"
          disabled={disabled}
          onClick={context.logout}
          title={c.logoutHint}
          data-testid="demo-access-logout"
        >
          {c.logout}
        </button>
      </div>
    </details>
  );
}
