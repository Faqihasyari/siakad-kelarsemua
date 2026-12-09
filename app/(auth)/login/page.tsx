import { redirect } from "next/navigation";
import {
  getDefaultHomeRoute,
  getTenantContext,
  SubscriptionBlockedError,
} from "@/lib/auth";
import { isSandboxIntegrationActive } from "@/lib/env";
import { LoginForm } from "./login-form";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  try {
    const ctx = await getTenantContext();
    redirect(getDefaultHomeRoute(ctx.role));
  } catch (err) {
    if (err instanceof SubscriptionBlockedError) {
      redirect(`/langganan-terblokir?status=${err.subscriptionStatus}`);
    }
    // Belum login: lanjut tampilkan form login.
  }

  const params = await searchParams;
  const initialError =
    typeof params.error === "string" && params.error.trim().length > 0
      ? params.error.trim()
      : null;

  return (
    <LoginForm
      sandboxMode={isSandboxIntegrationActive()}
      initialError={initialError}
    />
  );
}
