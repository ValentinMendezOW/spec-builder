import { describe, expect, it } from "vitest";
import { payloadActor, requestActor } from "@/lib/api/request-actor";

const request = (actor: unknown) =>
  new Request("http://localhost/api/projects/demo/actions", {
    headers: {
      "x-specbuilder-actor": encodeURIComponent(JSON.stringify(actor)),
    },
  });

describe("local author attribution boundary", () => {
  it("keeps identity separate from the selected role and labels a browser declaration honestly", () => {
    const first = requestActor(
      request({ id: "local-person-a", name: "Ana Pérez", role: "App Owner" }),
    );
    const second = requestActor(
      request({ id: "local-person-a", name: "Ana Pérez", role: "Tech Lead" }),
    );
    expect(first).toEqual({
      actorType: "Human",
      actorId: "local-person-a",
      actorDisplayName: "Ana Pérez",
      actorRole: "App Owner",
      identityKind: "local-declared",
    });
    expect(second?.actorId).toBe(first?.actorId);
    expect(second?.actorDisplayName).toBe(first?.actorDisplayName);
    expect(second?.actorRole).toBe("Tech Lead");
  });
  it.each([
    {
      id: "local-a",
      name: "Ana",
      role: "App Owner",
      identityKind: "authenticated",
    },
    { id: "local-a", name: "Ana", role: "App Owner", actorType: "System" },
    { id: "local-a", name: "Ana", role: "Unknown role" },
    { id: "../actor", name: "Ana", role: "App Owner" },
  ])("rejects forged or invalid identity metadata %#", (actor) => {
    expect(() => requestActor(request(actor))).toThrow();
  });
  it("does not invent a name from the actor ID or a legacy role label", () => {
    expect(
      payloadActor({ actorId: "app-owner", actorDisplayName: "App Owner" }),
    ).toMatchObject({
      actorDisplayName: null,
      identityKind: "unknown",
      actorRole: null,
    });
    expect(
      requestActor(request({ id: "local-a", name: null, role: "App Owner" })),
    ).toMatchObject({ actorDisplayName: null, actorRole: "App Owner" });
    expect(requestActor(new Request("http://localhost"))).toBeUndefined();
  });
});
