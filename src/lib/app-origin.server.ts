/** Railway terminates TLS before Node. Use the configured public origin for browser guards. */
export function appOrigin(request: Request): string {
  const configured = process.env.APP_ORIGIN?.trim();
  return configured ? new URL(configured).origin : new URL(request.url).origin;
}
