import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";

const causes = ["general", "pet_food", "vet_care", "rescue", "shelter"];

export async function createDonation(req: AuthRequest, res: Response) {
  const { donorName, email, amount, cause, message } = req.body ?? {};
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) {
    return res.status(400).json({ message: "Enter a donation amount greater than 0" });
  }
  const cleanCause = String(cause ?? "general");
  if (!causes.includes(cleanCause)) {
    return res.status(400).json({ message: "Choose a valid donation cause" });
  }
  const donation = await store().create("donations", {
    ownerId: req.user?._id ?? "guest",
    donorName: String(donorName ?? "").trim(),
    email: String(email ?? "").trim().toLowerCase(),
    amount: Math.round(value * 100) / 100,
    cause: cleanCause,
    message: String(message ?? "").trim(),
    status: "pledged",
  });
  return res.status(201).json({
    donationId: `DON-${donation._id.slice(0, 8).toUpperCase()}`,
    amount: donation.amount,
    cause: donation.cause,
    status: donation.status,
    message: "Thank you! This is a demo pledge. No payment has been taken.",
  });
}

export async function listDonations(_req: AuthRequest, res: Response) {
  const donations = await store().list("donations");
  return res.json(donations);
}
