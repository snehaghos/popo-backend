import bcrypt from "bcryptjs";
import type { ApplicationType, Doc, Role } from "../types";
import { store } from "../store";
import { userRoles } from "../controllers/authController";

export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

export function findByEmail(email: string): Promise<Doc | null> {
  const clean = normalizeEmail(email);
  return store().findOne("users", (u) => normalizeEmail(u.email) === clean);
}

export type AccountResult =
  | { ok: true; user: Doc; created: boolean }
  | { ok: false; status: number; message: string };

/**
 * Resolve the user account for a partner application.
 * - Signed-in users reuse their existing account.
 * - Guests must create an account with a password.
 */
export async function resolveApplicantUser(input: {
  userId?: string;
  name: string;
  email: string;
  phone?: string;
  password?: string;
}): Promise<AccountResult> {
  const cleanEmail = normalizeEmail(input.email);
  if (!emailPattern.test(cleanEmail)) {
    return { ok: false, status: 400, message: "Please enter a valid email address" };
  }

  if (input.userId) {
    const existingUser = await store().get("users", input.userId);
    if (!existingUser) return { ok: false, status: 401, message: "Session expired. Please sign in again." };
    return { ok: true, user: existingUser, created: false };
  }

  const existing = await findByEmail(cleanEmail);
  if (existing) {
    return {
      ok: false,
      status: 409,
      message: "An account with this email already exists. Please sign in to apply with your existing account.",
    };
  }

  if (!String(input.password ?? "") || String(input.password).length < 6) {
    return { ok: false, status: 400, message: "Please create a password with at least 6 characters" };
  }

  const hashed = await bcrypt.hash(String(input.password), 10);
  const user = await store().create("users", {
    name: input.name || cleanEmail,
    email: cleanEmail,
    phone: input.phone ?? "",
    password: hashed,
    role: "pet_owner" as Role,
    roles: ["pet_owner"] as Role[],
    status: "active",
  });
  return { ok: true, user, created: true };
}

export async function hasOpenApplication(userId: string, type: ApplicationType): Promise<Doc | null> {
  return store().findOne(
    "partnerApplications",
    (a) => a.userId === userId && a.type === type && ["pending", "under_review", "approved"].includes(a.status),
  );
}

export function addRoleToUser(user: Doc, role: Role) {
  const roles = userRoles(user);
  if (!roles.includes(role)) roles.push(role);
  return { role, roles };
}
