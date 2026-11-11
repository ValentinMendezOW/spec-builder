import { isActorRole, type ActorRole } from "@/lib/bbva-roles";

const KEY = "specbuilder.local-identity.v1";
export type LocalIdentity = {
  id: string;
  name: string | null;
  role: ActorRole | null;
};
let memory: LocalIdentity | null = null;

export function getLocalIdentity(): LocalIdentity {
  if (typeof window === "undefined")
    return { id: "unrecorded", name: null, role: null };
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(KEY) ?? "null",
    ) as LocalIdentity | null;
    if (
      saved &&
      typeof saved.id === "string" &&
      /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(saved.id) &&
      (saved.name === null ||
        (typeof saved.name === "string" && saved.name.length <= 200)) &&
      (saved.role === null || isActorRole(saved.role))
    )
      return saved;
  } catch {
    /* A denied storage permission must not prevent using the app. */
  }
  memory ??= { id: `local-${crypto.randomUUID()}`, name: null, role: null };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* memory fallback */
  }
  return memory;
}

export function saveLocalIdentity(
  update: Partial<Pick<LocalIdentity, "name" | "role">>,
): LocalIdentity {
  memory = { ...getLocalIdentity(), ...update };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* memory fallback */
  }
  return memory;
}

/** Same-origin API writes only; no credential or author declaration goes to providers. */
export function attributedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const method = (
    init?.method ?? (input instanceof Request ? input.method : "GET")
  ).toUpperCase();
  if (!url.startsWith("/api/") || method === "GET" || method === "HEAD")
    return fetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set(
    "x-specbuilder-actor",
    encodeURIComponent(JSON.stringify(getLocalIdentity())),
  );
  if (!headers.has("x-correlation-id"))
    headers.set("x-correlation-id", crypto.randomUUID());
  return fetch(input, { ...init, headers });
}
