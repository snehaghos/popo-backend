import { Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AuthRequest, Role } from "../types";
import { store } from "../store";
import { defaultPets, medicalRecords, vaccinations } from "../data/seed";
import { REFRESH_SECRET, signAccessToken, signRefreshToken } from "../middleware/auth";

const REFRESH_COOKIE = "refreshToken";

export function userRoles(user: any): Role[] {
  const roles: Role[] = Array.isArray(user?.roles) ? [...user.roles] : [];
  if (user?.role && !roles.includes(user.role)) roles.unshift(user.role);
  return roles;
}

export function publicUser(user: any) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? "",
    role: user.role as Role,
    roles: userRoles(user),
    subscriptionPlan: user.subscriptionPlan ?? "free",
  };
}

function normalizeEmail(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  };
}

export async function issueTokens(user: any) {
  const accessToken = signAccessToken({ _id: user._id, role: user.role });
  const refreshToken = signRefreshToken({ _id: user._id });
  await store().update("users", user._id, {
    refreshToken,
    roles: userRoles(user),
  });
  return { accessToken, refreshToken };
}

/** Public registration is for pet owners only. The role is always set on the server. */
export async function register(req: AuthRequest, res: Response) {
  const { name, email, phone, password, confirmPassword } = req.body ?? {};
  const cleanName = String(name ?? "").trim();
  const cleanEmail = normalizeEmail(email);
  const cleanPhone = String(phone ?? "").trim();

  if (!cleanName || !cleanEmail || !cleanPhone || !password) {
    return res.status(400).json({ message: "Full name, email, phone number and password are required" });
  }
  if (!emailPattern.test(cleanEmail)) {
    return res.status(400).json({ message: "Please enter a valid email address" });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }
  if (confirmPassword !== undefined && String(password) !== String(confirmPassword)) {
    return res.status(400).json({ message: "Passwords do not match" });
  }
  if (req.body?.acceptedTerms === false) {
    return res.status(400).json({ message: "You must agree to the terms and conditions" });
  }

  try {
    const existing = await store().findOne("users", (u) => normalizeEmail(u.email) === cleanEmail);
    if (existing) return res.status(409).json({ message: "An account with this email already exists" });

    const hashed = await bcrypt.hash(String(password), 10);
    // Never accept a client-supplied role or roles. Public registration is always a pet owner.
    const user = await store().create("users", {
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      password: hashed,
      role: "pet_owner" as Role,
      roles: ["pet_owner"] as Role[],
      status: "active",
    });

    for (const pet of defaultPets) {
      await store().create("pets", {
        ...pet,
        ownerId: user._id,
        owner: "You",
        medicalRecords,
        vaccinations,
      });
    }

    const { accessToken, refreshToken } = await issueTokens(user);
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions());
    return res.status(201).json({
      message: "Registered successfully",
      accessToken,
      refreshToken,
      user: publicUser(user),
    });
  } catch (err) {
    console.error("register error", err);
    return res.status(500).json({ message: "Server error" });
  }
}

export async function login(req: AuthRequest, res: Response) {
  const { email, password } = req.body ?? {};
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !password) return res.status(400).json({ message: "Email and password are required" });

  try {
    const user = await store().findOne("users", (u) => normalizeEmail(u.email) === cleanEmail);
    if (!user) return res.status(401).json({ message: "Invalid email or password" });

    const valid = await bcrypt.compare(String(password), user.password);
    if (!valid) return res.status(401).json({ message: "Invalid email or password" });

    if (user.status === "suspended") {
      return res.status(403).json({ message: "This account is suspended. Please contact POPO support." });
    }

    const roles = userRoles(user);
    const { accessToken, refreshToken } = await issueTokens({ ...user, roles });
    res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions());

    return res.json({ accessToken, refreshToken, user: publicUser({ ...user, roles }) });
  } catch (err) {
    console.error("login error", err);
    return res.status(500).json({ message: "Server error" });
  }
}

export async function refreshToken(req: AuthRequest, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
  if (!token) return res.status(401).json({ message: "No refresh token" });

  try {
    const decoded = jwt.verify(token, REFRESH_SECRET()) as { _id: string };
    const user = await store().get("users", decoded._id);
    if (!user || user.refreshToken !== token) {
      return res.status(403).json({ message: "Invalid refresh token" });
    }
    if (user.status === "suspended") {
      return res.status(403).json({ message: "This account is suspended" });
    }
    const accessToken = signAccessToken({ _id: user._id, role: user.role });
    return res.json({ accessToken, user: publicUser(user) });
  } catch {
    return res.status(403).json({ message: "Invalid or expired token" });
  }
}

export async function logout(req: AuthRequest, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
  if (token) {
    const user = await store().findOne("users", (u) => u.refreshToken === token);
    if (user) await store().update("users", user._id, { refreshToken: null });
  }
  res.clearCookie(REFRESH_COOKIE, { path: "/" });
  return res.json({ message: "Logged out" });
}

export async function updateProfile(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ message: "Not signed in" });
  const user = await store().get("users", req.user._id);
  if (!user) return res.status(404).json({ message: "User not found" });
  const { name, phone } = req.body ?? {};
  const patch: Record<string, any> = {};
  if (name !== undefined) {
    const cleanName = String(name).trim();
    if (!cleanName) return res.status(400).json({ message: "Name is required" });
    patch.name = cleanName;
  }
  if (phone !== undefined) patch.phone = String(phone).trim();
  const updated = await store().update("users", user._id, patch);
  return res.json({ user: publicUser(updated ?? { ...user, ...patch }) });
}

export async function me(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ message: "Not signed in" });
  const user = await store().get("users", req.user._id);
  if (!user) return res.status(404).json({ message: "User not found" });
  return res.json({ user: publicUser(user) });
}

/** Switch the active workspace to another role the user has been approved for. */
export async function switchRole(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ message: "Not signed in" });
  const requested = String(req.body?.role ?? "") as Role;
  const user = await store().get("users", req.user._id);
  if (!user) return res.status(404).json({ message: "User not found" });

  const roles = userRoles(user);
  if (!roles.includes(requested)) {
    return res.status(403).json({ message: "You are not approved for this workspace" });
  }

  const updated = await store().update("users", user._id, { role: requested, roles });
  const accessToken = signAccessToken({ _id: user._id, role: requested });
  return res.json({ accessToken, user: publicUser(updated ?? { ...user, role: requested, roles }) });
}
