import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";

export async function listContacts(req: AuthRequest, res: Response) {
  const contacts = await store().list("emergencyContacts");
  return res.json(
    contacts
      .filter((c) => c.ownerId === req.user!._id)
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))),
  );
}

export async function createContact(req: AuthRequest, res: Response) {
  const { name, phone, relationship, notes, notifyByEmail } = req.body ?? {};
  if (!name || !phone) return res.status(400).json({ message: "Contact name and phone are required" });
  const contact = await store().create("emergencyContacts", {
    ownerId: req.user!._id,
    name: String(name).trim(),
    phone: String(phone).trim(),
    relationship: String(relationship ?? "").trim(),
    notes: String(notes ?? "").trim(),
    notifyByEmail: Boolean(notifyByEmail),
    notifyBySms: true,
  });
  return res.status(201).json(contact);
}

export async function updateContact(req: AuthRequest, res: Response) {
  const contact = await store().get("emergencyContacts", String(req.params.id));
  if (!contact || contact.ownerId !== req.user!._id) return res.status(404).json({ message: "Contact not found" });
  const body = req.body ?? {};
  const patch: Record<string, any> = {};
  for (const key of ["name", "phone", "relationship", "notes"]) {
    if (key in body) patch[key] = String(body[key] ?? "").trim();
  }
  for (const key of ["notifyByEmail", "notifyBySms"]) if (key in body) patch[key] = Boolean(body[key]);
  const updated = await store().update("emergencyContacts", contact._id, patch);
  return res.json(updated);
}

export async function deleteContact(req: AuthRequest, res: Response) {
  const contact = await store().get("emergencyContacts", String(req.params.id));
  if (!contact || contact.ownerId !== req.user!._id) return res.status(404).json({ message: "Contact not found" });
  await store().remove("emergencyContacts", contact._id);
  return res.json({ message: "Contact removed" });
}
