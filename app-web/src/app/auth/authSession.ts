import {
  createAuthClient,
  normalizeError,
  userFacingErrorMessage,
} from "@ximatai/muyun-web-app";
import { createAppHttpClient } from "../http";

const tokenKey = "muyun.app.token";
const authClient = createAuthClient(createAppHttpClient());

export interface AuthSession {
  token: string;
  passwordChangeRequired: boolean;
}

export function restoreAuthSession(): AuthSession | undefined {
  const token = localStorage.getItem(tokenKey);
  return token ? { token, passwordChangeRequired: false } : undefined;
}

export async function signIn(
  username: string,
  password: string,
  tenantId?: string,
): Promise<AuthSession> {
  const result = await authClient.login({ username, password, tenantId });
  const session = {
    token: result.token,
    passwordChangeRequired: result.passwordChangeRequired === true,
  };
  localStorage.setItem(tokenKey, session.token);
  return session;
}

export async function changeOwnPassword(
  session: AuthSession,
  currentPassword: string,
  newPassword: string,
) {
  await authClient.changeOwnPassword(
    { currentPassword, newPassword },
    session.token,
  );
}

export async function signOut(session?: AuthSession) {
  if (session) await authClient.logout(session.token);
}

export function clearAuthSession(token: string) {
  if (localStorage.getItem(tokenKey) === token) {
    localStorage.removeItem(tokenKey);
  }
}

export function authErrorMessage(cause: unknown) {
  return userFacingErrorMessage(normalizeError(cause));
}

export function isAuthenticationFailure(cause: unknown) {
  const error = normalizeError(cause);
  return error.code === "AUTH_REQUIRED" || error.code === "AUTH_EXPIRED";
}

export function isPasswordChangeRequired(cause: unknown) {
  return normalizeError(cause).code === "PASSWORD_CHANGE_REQUIRED";
}
