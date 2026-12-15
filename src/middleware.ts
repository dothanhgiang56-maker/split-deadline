import { NextResponse, type NextRequest } from "next/server";
import { allowedFrontendOrigin } from "@/lib/cors";

export function middleware(request: NextRequest) {
  const origin = request.headers.get("Origin");
  const allowed = allowedFrontendOrigin(origin);
  if (origin && origin !== request.nextUrl.origin && !allowed) {
    return NextResponse.json({ error: "Website này chưa được cấp quyền gọi API." }, { status: 403 });
  }
  const response = request.method === "OPTIONS"
    ? new NextResponse(null, { status: 204 })
    : NextResponse.next();
  if (allowed) {
    response.headers.set("Access-Control-Allow-Origin", allowed);
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client-Auth");
    response.headers.set("Access-Control-Max-Age", "600");
    response.headers.set("Vary", "Origin");
  }
  return response;
}

export const config = { matcher: "/api/:path*" };
