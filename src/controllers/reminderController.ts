import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";

export async function listReminders(req: AuthRequest, res: Response) {
  const reminders = (await store().list("reminders")).filter((r) => r.ownerId === req.user!._id);
  reminders.sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));
  return res.json(reminders);
}

export async function createReminder(req: AuthRequest, res: Response) {
  const { petName, title, date, type, notes } = req.body ?? {};
  if (!title || !date) return res.status(400).json({ message: "Title and date are required" });
  const reminder = await store().create("reminders", {
    ownerId: req.user!._id,
    petName: String(petName ?? "").trim(),
    title: String(title).trim(),
    date: String(date),
    type: String(type ?? "general"),
    notes: String(notes ?? "").trim(),
    completed: false,
  });
  return res.status(201).json(reminder);
}

export async function updateReminder(req: AuthRequest, res: Response) {
  const reminder = await store().get("reminders", String(req.params.id));
  if (!reminder || reminder.ownerId !== req.user!._id) return res.status(404).json({ message: "Reminder not found" });
  const patch: Record<string, any> = {};
  if ("completed" in (req.body ?? {})) patch.completed = Boolean(req.body.completed);
  for (const key of ["petName", "title", "date", "type", "notes"]) {
    if (key in (req.body ?? {})) patch[key] = String(req.body[key] ?? "").trim();
  }
  const updated = await store().update("reminders", reminder._id, patch);
  return res.json(updated);
}

export async function deleteReminder(req: AuthRequest, res: Response) {
  const reminder = await store().get("reminders", String(req.params.id));
  if (!reminder || reminder.ownerId !== req.user!._id) return res.status(404).json({ message: "Reminder not found" });
  await store().remove("reminders", reminder._id);
  return res.json({ message: "Reminder removed" });
}
