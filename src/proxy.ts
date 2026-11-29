import { NextResponse, type NextRequest } from "next/server";

const isProd = process.env.NODE_ENV === "production";

/** The secret admin path, or null if ADMIN_PATH isn't configured (admin area switched off in production). */
function adminBase(): string | null {
  const p = (process.env.ADMIN_PATH || "").replace(/^\/+|\/+$/g, "");
  if (/^[A-Za-z0-9_-]{8,64}$/.test(p)) return `/${p}`;
  return isProd ? null : "/staff-dev";
}

function notFound(request: NextRequest) {
  // Rewriting to a route that doesn't exist renders the normal 404 page with a 404 status.
  return NextResponse.rewrite(new URL("/__not_found__", request.url));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const base = adminBase();

  // The admin UI lives at /admin internally but is only reachable through the secret ADMIN_PATH.
  // Direct requests to /admin always 404, so the URL can't be guessed by trying /admin.
  let rewriteTo: URL | null = null;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return notFound(request);
  if (base && (pathname === base || pathname.startsWith(`${base}/`))) {
    const hasSession = request.cookies.has(isProd ? "__Host-reads_session" : "reads_session");
    if (!hasSession) return notFound(request); // pages also check the admin role server-side
    rewriteTo = new URL(`/admin${pathname.slice(base.length)}${request.nextUrl.search}`, request.url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isProd ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://covers.openlibrary.org https://*.archive.org",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProd ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = rewriteTo
    ? NextResponse.rewrite(rewriteTo, { request: { headers: requestHeaders } })
    : NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (rewriteTo) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Cache-Control", "no-store");
  }
  return response;
}

export const config = {
  // Runs on prefetches too, so the /admin block and the admin rewrite can't be bypassed with a prefetch header.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|robots.txt).*)"],
};
