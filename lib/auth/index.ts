export {
  ForbiddenError,
  SubscriptionBlockedError,
  UnauthorizedError,
  assertRoleAccess,
  assertSchoolRoleAccess,
  getDefaultHomeRoute,
  getTenantContext,
  requirePageRole,
  requireRole,
  requireSchoolRole,
  resolveTenantContext,
  type SchoolTenantContext,
  type TenantContext,
  type TenantResolutionDeps,
} from "./tenant";
export {
  resolveOAuthLogin,
  type OAuthSchoolAccess,
  type OAuthUserProfile,
  type ResolveOAuthLoginDeps,
  type ResolveOAuthLoginResult,
} from "./oauth-callback";
export { createSupabaseAdminClient, createSupabaseServerClient } from "./supabase";
