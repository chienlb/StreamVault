import { NextRequest } from "next/server";

type Context = { params: Promise<{path?: string[]}> };

async function proxy(request: NextRequest, context: Context) {
  const {path = []} = await context.params;
  if (path.some((part) => !/^[a-zA-Z0-9-]+$/.test(part))) {
    return Response.json({message: "Not found."}, {status: 404});
  }
  const method = request.method;
  if (method !== "GET" && request.headers.get("x-streamvault-account") !== "1") {
    return Response.json({message: "Forbidden."}, {status: 403});
  }

  const api = process.env.LICENSE_API_URL || "http://localhost:3100";
  const headers = new Headers();
  const cookie = request.cookies.get("sv_account")?.value;
  if (cookie && /^[A-Za-z0-9_-]{43}$/.test(cookie)) headers.set("Cookie", "sv_account=" + cookie);
  if (method !== "GET") headers.set("X-StreamVault-Account", "1");
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);

  try {
    const upstream = await fetch(new URL("/account" + (path.length ? "/" + path.join("/") : ""), api), {
      method, headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000),
      body: method === "GET" ? undefined : await request.text(),
    });
    const responseHeaders = new Headers({"Cache-Control": "no-store"});
    const responseType = upstream.headers.get("content-type");
    if (responseType) responseHeaders.set("Content-Type", responseType);
    for (const value of upstream.headers.getSetCookie()) responseHeaders.append("Set-Cookie", value);
    return new Response(upstream.body, {status: upstream.status, headers: responseHeaders});
  } catch {
    return Response.json({message: "Account service is unavailable."}, {status: 503});
  }
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
