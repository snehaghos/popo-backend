import { Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { AuthRequest, Role } from "../types";
import { store } from "../store";
import { defaultPets, medicalRecords, vaccinations } from "../data/seed";
import { REFRESH_SECRET, signAccessToken, signRefreshToken } from "../middleware/auth";

const allowedRoles: Role[] = ["pet_owner", "admin", "ambulance_provider", "job_seeker"];

function publicUser(user: any) {
  return { _id: user._id, name: user.name, email: user.email, role: user.role };
}

export async function register(req: AuthRequest, res: Response) {
  const { name, email, password, role } = req.body ?? {};
  if (!name || !email || !password) {
    return res.status(400).json({ message: "Name, email and password are required" });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }
  if (role && !allowedRoles.includes(role)) {
    return res.status(400).json({ message: "Invalid role specified" });
  }

  try {
    const existing = await store().findOne("users", (u) => String(u.email).toLowerCase() === String(email).toLowerCase());
    if (existing) return res.status(400).json({ message: "Email already in use" });

    const hashed = await bcrypt.hash(password, 10);
    const user = await store().create("users", { name, email, password: hashed, role: role || "pet_owner" });

    // Give a new pet owner the starter pets so the dashboard is not empty.
    if ((role || "pet_owner") === "pet_owner") {
      for (const pet of defaultPets) {
        await store().create("pets", {
          ...pet,
          ownerId: user._id,
          owner: "You",
          medicalRecords,
          vaccinations,
        });
      }
    }

    return res.status(201).json({ message: "Registered successfully", user: publicUser(user) });
  } catch (err) {
    console.error("register error", err);
    return res.status(500).json({ message: "Server error" });
  }
}

export async function login(req: AuthRequest, res: Response) {
  const { email, password } = req.body ?? {};
  if (!email || !password) return res.status(400).json({ message: "Email and password are required" });

  try {
    const user = await store().findOne("users", (u) => String(u.email).toLowerCase() === String(email).toLowerCase());
    if (!user) return res.status(400).json({ message: "User not found" });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ message: "Invalid credentials" });

    const accessToken = signAccessToken({ _id: user._id, role: user.role });
    const refreshToken = signRefreshToken({ _id: user._id });
    await store().update("users", user._id, { refreshToken });

    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.json({ refreshToken, accessToken, user: publicUser(user) });
  } catch (err) {
    console.error("login error", err);
    return res.status(500).json({ message: "Server error" });
  }
}

export async function refreshToken(req: AuthRequest, res: Response) {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!token) return res.status(401).json({ message: "No refresh token" });

  try {
    const decoded = jwt.verify(token, REFRESH_SECRET()) as { _id: string };
    const user = await store().get("users", decoded._id);
    if (!user || user.refreshToken !== token) {
      return res.status(403).json({ message: "Invalid refresh token" });
    }
    const accessToken = signAccessToken({ _id: user._id, role: user.role });
    return res.json({ accessToken, user: publicUser(user) });
  } catch {
    return res.status(403).json({ message: "Invalid or expired token" });
  }
}

export async function logout(req: AuthRequest, res: Response) {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  if (token) {
    const user = await store().findOne("users", (u) => u.refreshToken === token);
    if (user) await store().update("users", user._id, { refreshToken: null });
  }
  res.clearCookie("refreshToken");
  return res.json({ message: "Logged out" });
}

export async function me(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ message: "Not signed in" });
  const user = await store().get("users", req.user._id);
  if (!user) return res.status(404).json({ message: "User not found" });
  return res.json({ user: publicUser(user) });
}
