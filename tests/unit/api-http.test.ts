import { describe, expect, it } from "vitest";
import { POST as publishJira } from "@/app/api/projects/[projectId]/jira/publish/route";
import { assertTrustedJsonMutation } from "@/lib/api/http";

describe("API mutation boundary", () => {
  it("accepts same-origin JSON requests", () => {
    expect(() =>
      assertTrustedJsonMutation(
        new Request("http://127.0.0.1:3000/api/projects/demo/actions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://127.0.0.1:3000",
            "sec-fetch-site": "same-origin",
          },
          body: "{}",
        }),
      ),
    ).not.toThrow();

    expect(() =>
      assertTrustedJsonMutation(
        new Request("http://internal-proxy:3000/api/projects/demo/actions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://127.0.0.1:3000",
            "sec-fetch-site": "same-origin",
          },
          body: "{}",
        }),
      ),
    ).not.toThrow();
  });

  it("blocks cross-origin and non-JSON mutation requests", () => {
    expect(() =>
      assertTrustedJsonMutation(
        new Request("http://127.0.0.1:3000/api/projects/demo/actions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://attacker.example",
            "sec-fetch-site": "cross-site",
          },
          body: "{}",
        }),
      ),
    ).toThrow(/Cross-site/);
    expect(() =>
      assertTrustedJsonMutation(
        new Request("http://localhost:3000/api/projects/demo/actions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://attacker.example",
          },
          body: "{}",
        }),
      ),
    ).toThrow(/Cross-origin/);
    expect(() =>
      assertTrustedJsonMutation(
        new Request("http://127.0.0.1:3000/api/projects/demo/readiness", {
          method: "POST",
        }),
      ),
    ).toThrow(/requires JSON/);
  });

  it("blocks Jira publication in the active BRD scope", async () => {
    const response = await publishJira(
      new Request("http://127.0.0.1:3000/api/projects/demo/jira/publish", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://127.0.0.1:3000",
          "sec-fetch-site": "same-origin",
        },
        body: "{}",
      }),
      { params: Promise.resolve({ projectId: "demo" }) },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "FORBIDDEN",
        message: "Downstream delivery is unavailable in the active BRD scope.",
      },
    });
  });
});
