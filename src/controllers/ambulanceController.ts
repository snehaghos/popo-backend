import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

export async function createApplication(req: AuthRequest, res: Response) {
  const { businessName, contactPerson, phoneNumber, licenseNumber, services } = req.body ?? {};
  if (!businessName || !contactPerson || !phoneNumber || !licenseNumber) {
    return res.status(400).json({ message: "Business name, contact person, phone and license number are required" });
  }
  if (!Array.isArray(services) || services.length === 0) {
    return res.status(400).json({ message: "Pick at least one service" });
  }
  const application = await store().create("ambulanceApplications", {
    ...req.body,
    ownerId: ownerId(req),
    status: "pending",
  });
  return res.status(201).json(application);
}

export async function listApplications(req: AuthRequest, res: Response) {
  const scope = ownerId(req);
  const applications = (await store().list("ambulanceApplications")).filter((a) => a.ownerId === scope);
  return res.json(applications);
}
