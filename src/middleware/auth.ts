import { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthRequest, Role, TokenPayload } from "../types";
import { store } from "../store";

const ACCESS_SECRET = () => process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || "dev-access-secret";
export const REFRESH_SECRET = () => process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET || "dev-refresh-secret";

export function signAccessToken(user: { _id: string; role: Role }) {
  return jwt.sign({ _id: user._id, role: user.role }, ACCESS_SECRET(), {
    expiresIn: (process.env.ACCESS_TOKEN_EXPIRY || "15m") as jwt.SignOptions["expiresIn"],
  });
}

export function signRefreshToken(user: { _id: string }) {
  return jwt.sign({ _id: user._id }, REFRESH_SECRET(), {
    expiresIn: (process.env.REFRESH_TOKEN_EXPIRY || "7d") as jwt.SignOptions["expiresIn"],
  });
}

function readToken(req: AuthRequest): string | undefined {
  const header = req.header("Authorization");
  if (header?.startsWith("Bearer ")) return header.slice(7);
  return undefined;
}

/** Reject the request when there is no valid access token. */
export function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ message: "Access denied" });
  try {
    req.user = jwt.verify(token, ACCESS_SECRET()) as TokenPayload;
    return next();
  } catch {
    return res.status(401).json({ message: "Access token expired or invalid" });
  }
}

/** Attach req.user when a valid token exists, but let guests through too. */
export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = readToken(req);
  if (token) {
    try {
      req.user = jwt.verify(token, ACCESS_SECRET()) as TokenPayload;
    } catch {
      // ignore invalid token for public routes
    }
  }
  next();
}

export function authorizeRoles(...roles: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden - insufficient role" });
    }
    next();
  };
}

/** Allow only users whose saved subscription is not the free plan. */
export async function requirePremium(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ message: "Access denied" });
  try {
    const user = await store().get("users", req.user._id);
    const plan = user?.subscriptionPlan ?? "free";
    if (!user || plan === "free") {
      return res.status(403).json({ message: "This feature needs a POPO Premium plan" });
    }
    return next();
  } catch {
    return res.status(500).json({ message: "Server error" });
  }
}

/** Owner scope key: the signed-in user id, or the shared demo scope for guests. */
export function ownerId(req: AuthRequest): string {
  return req.user?._id ?? "demo";
}
