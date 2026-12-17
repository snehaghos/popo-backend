import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

export async function listActivities(req: AuthRequest, res: Response) {
  const scope = ownerId(req);
  const petName = typeof req.query.pet === "string" ? req.query.pet : undefined;
  let activities = (await store().list("activities")).filter((a) => a.ownerId === scope);
  if (petName) activities = activities.filter((a) => String(a.petName).toLowerCase() === petName.toLowerCase());
  activities.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return res.json(activities);
}

export async function createActivity(req: AuthRequest, res: Response) {
  const { petName, type, title } = req.body ?? {};
  if (!petName || !type || !title) {
    return res.status(400).json({ message: "Pet name, activity type and title are required" });
  }
  const activity = await store().create("activities", { ...req.body, ownerId: ownerId(req) });
  return res.status(201).json(activity);
}
