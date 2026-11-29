import { NextRequest, NextResponse } from "next/server";

import { accountsFetch } from "@/lib/accounts-server";
import { canAccessDashboard, hasPermission } from "@/lib/permissions";
import { getAdmin, type SessionUser } from "@/lib/session";
import { expectedOrigin } from "@/lib/origin";

type Rule = { method: "GET" | "POST"; pattern: RegExp };

// Client paths (relative to /api/accounts) the panel is allowed to call.
const ALLOWED: Rule[] = [
  { method: "GET", pattern: /^stats\/users$/ },
  { method: "GET", pattern: /^stats\/active-users-chart$/ },
  { method: "GET", pattern: /^settings$/ },
  { method: "POST", pattern: /^settings$/ },
  { method: "GET", pattern: /^users$/ },
  { method: "POST", pattern: /^users$/ },
  { method: "GET", pattern: /^activity$/ },
  { method: "GET", pattern: /^users\/\d+$/ },
  { method: "GET", pattern: /^users\/\d+\/kyc\/documents\/(document|selfie|address-proof)$/ },
  { method: "POST", pattern: /^users\/\d+\/kyc$/ },
  {
    method: "POST",
    pattern: /^users\/\d+\/(suspend|unsuspend|revoke-sessions|verify-email)$/,
  },
];

function permissionFor(subpath: string, method: string): string | null {
  if (subpath === "settings") return "accounts.settings";
  if (method === "GET" && subpath === "users") return "accounts.view";
  if (method === "POST" && subpath === "users") return "accounts.create";
  if (method === "GET" && /^stats\//.test(subpath)) return "accounts.view";
  if (method === "GET" && /^activity$/.test(subpath)) return "accounts.view";
  if (method === "GET" && /^users\/\d+$/.test(subpath)) return "accounts.view";
  if (method === "GET" && /^users\/\d+\/kyc\/documents\/(document|selfie|address-proof)$/.test(subpath)) {
    return "accounts.verify";
  }
  if (method === "POST" && /^users\/\d+\/(suspend|unsuspend)$/.test(subpath)) {
    return "accounts.suspend";
  }
  if (method === "POST" && /^users\/\d+\/verify-email$/.test(subpath)) {
    return "accounts.verify";
  }
  if (method === "POST" && /^users\/\d+\/kyc$/.test(subpath)) {
    return "accounts.verify";
  }
  if (method === "POST" && /^users\/\d+\/revoke-sessions$/.test(subpath)) {
    return "accounts.revoke_sessions";
  }
  return null;
}

async function handler(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  let admin: SessionUser;
  try {
    const currentAdmin = await getAdmin();
    if (!currentAdmin) {
      return NextResponse.json({ message: "Not signed in." }, { status: 401 });
    }
    admin = currentAdmin;
  } catch (error) {
    console.error("Accounts proxy authentication is unavailable:", error);
    return NextResponse.json(
      { message: "Panel authentication is temporarily unavailable." },
      { status: 503 },
    );
  }

  const { path } = await context.params;
  const subpath = path.join("/");
  const allowed = ALLOWED.some(
    (rule) => rule.method === request.method && rule.pattern.test(subpath),
  );
  if (!allowed) {
    return NextResponse.json(
      { message: `Panel proxy: ${request.method} /${subpath} is not allowed.` },
      { status: 404 },
    );
  }

  if (!canAccessDashboard(admin.dashboards, "accounts")) {
    return NextResponse.json({ message: "You do not have access to Accounts." }, { status: 403 });
  }

  const requiredPermission = permissionFor(subpath, request.method);
  if (!requiredPermission || !hasPermission(admin.permissions, requiredPermission)) {
    return NextResponse.json(
      { message: `Missing required permission: ${requiredPermission ?? "unmapped route"}.` },
      { status: 403 },
    );
  }

  if (request.method === "POST" && request.headers.get("origin") !== expectedOrigin(request)) {
    return NextResponse.json({ message: "Invalid request origin." }, { status: 403 });
  }

  try {
    const target = subpath.startsWith("stats/")
      ? `/api/internal/${subpath}`
      : `/api/internal/admin/${subpath}`;
    const hasBody =
      request.method === "POST" &&
      (subpath === "settings" || subpath === "users" || /^users\/\d+\/kyc$/.test(subpath));
    const response = await accountsFetch(
      `${target}${request.nextUrl.search}`,
      {
        method: request.method,
        ...(hasBody && {
          headers: { "Content-Type": "application/json" },
          body: await request.text(),
        }),
      },
      admin.email,
    );

    const isKycDocument =
      request.method === "GET" &&
      /^users\/\d+\/kyc\/documents\/(document|selfie|address-proof)$/.test(subpath);
    const rejected = response.status === 401 || response.status === 403;
    const status = rejected ? 502 : response.status;
    if (isKycDocument) {
      if (rejected) {
        return NextResponse.json(
          { message: "Accounts service credentials rejected." },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (!response.ok) {
        return NextResponse.json(
          { message: response.status === 404 ? "KYC document not found." : "Could not retrieve the KYC document." },
          { status: response.status === 404 ? 404 : 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
      if (!contentType || !["image/png", "image/jpeg", "application/pdf"].includes(contentType) || !response.body) {
        return NextResponse.json(
          { message: "Accounts service returned an unsupported KYC document." },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      return new NextResponse(response.body, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": "inline",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const body = rejected
      ? JSON.stringify({ message: "Accounts service credentials rejected." })
      : await response.text();

    return new NextResponse(body, {
      status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Accounts proxy request failed:", error);
    return NextResponse.json({ message: "Accounts service is unavailable." }, { status: 502 });
  }
}

export const GET = handler;
export const POST = handler;
