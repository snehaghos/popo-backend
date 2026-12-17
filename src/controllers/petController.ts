import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

export async function listPets(req: AuthRequest, res: Response) {
  const scope = ownerId(req);
  const pets = await store().list("pets");
  return res.json(pets.filter((pet) => pet.ownerId === scope));
}

export async function createPet(req: AuthRequest, res: Response) {
  const { name, breed, type } = req.body ?? {};
  if (!name || !breed || !type) {
    return res.status(400).json({ message: "Name, breed and pet type are required" });
  }
  const pet = await store().create("pets", {
    ...req.body,
    ownerId: ownerId(req),
    owner: "You",
    status: req.body.status || "healthy",
    medicalRecords: req.body.medicalRecords || [],
    vaccinations: req.body.vaccinations || [],
  });
  return res.status(201).json(pet);
}

export async function getPet(req: AuthRequest, res: Response) {
  const pet = await store().get("pets", String(req.params.id));
  if (!pet || pet.ownerId !== ownerId(req)) return res.status(404).json({ message: "Pet not found" });
  return res.json(pet);
}

export async function updatePet(req: AuthRequest, res: Response) {
  const pet = await store().get("pets", String(req.params.id));
  if (!pet || pet.ownerId !== ownerId(req)) return res.status(404).json({ message: "Pet not found" });
  const allowed = ["name", "breed", "type", "age", "weight", "gender", "image", "status", "microchip", "notes", "birthdate"];
  const patch: Record<string, any> = {};
  for (const key of allowed) if (key in (req.body ?? {})) patch[key] = req.body[key];
  const updated = await store().update("pets", pet._id, patch);
  return res.json(updated);
}

export async function deletePet(req: AuthRequest, res: Response) {
  const pet = await store().get("pets", String(req.params.id));
  if (!pet || pet.ownerId !== ownerId(req)) return res.status(404).json({ message: "Pet not found" });
  await store().remove("pets", pet._id);
  return res.json({ message: "Pet removed" });
}
