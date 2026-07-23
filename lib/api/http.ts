import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export interface ApiErrorShape {
  code: string;
  message: string;
  details?: unknown;
}

export function correlationId(request?: Request): string {
  const incoming = request?.headers.get("x-correlation-id")?.trim();
  return incoming && /^[a-zA-Z0-9._-]{8,128}$/.test(incoming)
    ? incoming
    : randomUUID();
}

export function assertTrustedMutationOrigin(request: Request): void {
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") {
    throw Object.assign(
      new Error("Cross-site mutation requests are blocked."),
      {
        code: "FORBIDDEN",
      },
    );
  }
  // Browsers set this forbidden header from the real page/request relationship.
  // Trust it before comparing a proxy-rewritten request URL with Origin.
  if (fetchSite === "same-origin") return;
  const origin = request.headers.get("origin");
  if (origin) {
    let trusted = false;
    try {
      trusted = new URL(origin).origin === new URL(request.url).origin;
    } catch {
      trusted = false;
    }
    if (!trusted) {
      throw Object.assign(
        new Error("Cross-origin mutation requests are blocked."),
        {
          code: "FORBIDDEN",
        },
      );
    }
  }
}

export function assertTrustedJsonMutation(request: Request): void {
  assertTrustedMutationOrigin(request);
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw Object.assign(new Error("This endpoint requires JSON."), {
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
  }
}

export function ok<T>(data: T, id: string, status = 200): NextResponse {
  return NextResponse.json(
    { data, correlationId: id },
    { status, headers: { "x-correlation-id": id } },
  );
}

export function fail(
  error: ApiErrorShape,
  id: string,
  status = 400,
): NextResponse {
  return NextResponse.json(
    { error, correlationId: id },
    { status, headers: { "x-correlation-id": id } },
  );
}

export function routeError(error: unknown, id: string): NextResponse {
  if (error instanceof ZodError) {
    return fail(
      {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: error.flatten(),
      },
      id,
      422,
    );
  }
  const known = error as { code?: string; message?: string; name?: string };
  const code =
    known.name === "InvalidWorkflowTransitionError"
      ? "INVALID_WORKFLOW_TRANSITION"
      : known.code;
  const statuses: Record<string, number> = {
    NOT_FOUND: 404,
    FORBIDDEN: 403,
    JIRA_WRITE_DISABLED: 403,
    FILE_TOO_LARGE: 413,
    UNSUPPORTED_FILE: 415,
    UNSUPPORTED_MEDIA_TYPE: 415,
    MIME_MISMATCH: 415,
    MODEL_INPUT_TOO_LARGE: 413,
    EMPTY_SOURCE: 422,
    PARSE_FAILED: 422,
    CONFLICT: 409,
    INVALID_WORKFLOW_TRANSITION: 409,
    EXTERNAL_SERVICE_ERROR: 502,
  };
  const status = code ? (statuses[code] ?? 500) : 500;
  return fail(
    {
      code: status === 500 ? "INTERNAL_ERROR" : (code ?? "REQUEST_FAILED"),
      message:
        status === 500
          ? "The operation could not be completed."
          : (known.message ?? "Request failed."),
    },
    id,
    status,
  );
}
