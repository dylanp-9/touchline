export type ReportableError = Error & { digest?: string };

export function reportClientError(
  error: ReportableError,
  context?: Record<string, unknown>
): void {
  const payload = {
    name: error.name,
    message: error.message,
    digest: error.digest ?? null,
    stack: process.env.NODE_ENV !== "production" ? error.stack : undefined,
    context: context ?? {},
    timestamp: new Date().toISOString(),
  };

  // Always log structured error details to the console for diagnostics
  console.error("[Touchline Error]", payload);

  // SENTRY_HOOK: When @sentry/nextjs is installed, replace this block with:
  //   import * as Sentry from "@sentry/nextjs";
  //   Sentry.captureException(error, { extra: context });
  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    // Sentry DSN detected; wire Sentry.captureException(error, { extra: context }) here.
  }
}
