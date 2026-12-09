import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { requireSupabasePublicEnv } from "@/lib/env";

const ROLE_VALUES = ["super_admin", "school_admin", "treasurer", "teacher"] as const;
type AppRole = (typeof ROLE_VALUES)[number];

function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && (ROLE_VALUES as readonly string[]).includes(value);
}

function defaultHomeForRole(role: AppRole): string {
  switch (role) {
    case "super_admin":
      return "/super-admin";
    case "school_admin":
      return "/tu";
    case "treasurer":
      return "/bendahara";
    case "teacher":
      return "/guru";
  }
}

function isRoleAllowedOnPath(role: AppRole, pathname: string): boolean {
  if (pathname.startsWith("/super-admin")) return role === "super_admin";
  if (pathname.startsWith("/tu")) return role === "school_admin";
  if (pathname.startsWith("/bendahara")) return role === "treasurer";
  if (pathname.startsWith("/guru")) return role === "teacher";
  if (pathname.startsWith("/langganan-terblokir")) return role !== "super_admin";
  return true;
}

const PROTECTED_PREFIXES = [
  "/super-admin",
  "/tu",
  "/bendahara",
  "/guru",
  "/langganan-terblokir",
];

/**
 * Next.js 16 Proxy (`proxy.ts`) untuk penyegaran sesi Supabase SSR dan guard rute RBAC awal.
 * Verifikasi sesi tetap memakai `supabase.auth.getUser()`.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Rute callback Google OAuth bersifat publik dan menukar PKCE code sendiri.
  if (pathname.startsWith("/auth/callback")) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const { url, anonKey } = requireSupabasePublicEnv();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isProtected = PROTECTED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

  if (!user && isProtected) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user) {
    const rawRole = user.app_metadata?.role;
    const role = isAppRole(rawRole) ? rawRole : null;

    if (pathname === "/login" && role) {
      return NextResponse.redirect(
        new URL(defaultHomeForRole(role), request.url)
      );
    }

    if (isProtected && role && !isRoleAllowedOnPath(role, pathname)) {
      return NextResponse.redirect(
        new URL(defaultHomeForRole(role), request.url)
      );
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
