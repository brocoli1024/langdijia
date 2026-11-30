import { NextRequest, NextResponse } from "next/server";
export function proxy(req: NextRequest) {
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    req.nextUrl.pathname !== "/api/payment/webhook"
  ) {
    const origin = req.headers.get("origin");
    if (
      req.headers.get("sec-fetch-site") === "cross-site" ||
      (origin &&
        new URL(origin).host !== req.nextUrl.host &&
        new URL(origin).host !== req.headers.get("host"))
    )
      return new NextResponse(null, { status: 403 });
  }
  return NextResponse.next();
}
export const config = { matcher: "/api/:path*" };
