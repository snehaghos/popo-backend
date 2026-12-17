import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

export async function listOwners(_req: AuthRequest, res: Response) {
  return res.json(await store().list("owners"));
}

export async function sendMessage(req: AuthRequest, res: Response) {
  const { ownerId: toOwnerId, ownerName, message } = req.body ?? {};
  if (!toOwnerId || !message || !String(message).trim()) {
    return res.status(400).json({ message: "Owner and message are required" });
  }
  const saved = await store().create("messages", {
    fromOwnerId: ownerId(req),
    toOwnerId,
    ownerName: ownerName || "",
    message: String(message).trim(),
  });
  return res.status(201).json(saved);
}

export async function connectOwner(req: AuthRequest, res: Response) {
  const { ownerId: toOwnerId, ownerName } = req.body ?? {};
  if (!toOwnerId) return res.status(400).json({ message: "Owner is required" });
  const from = ownerId(req);
  const existing = await store().findOne(
    "connections",
    (c) => c.fromOwnerId === from && c.toOwnerId === toOwnerId,
  );
  if (existing) return res.json(existing);
  const connection = await store().create("connections", { fromOwnerId: from, toOwnerId, ownerName: ownerName || "", status: "pending" });
  return res.status(201).json(connection);
}
