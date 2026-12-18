import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";

export type PlanId = "free" | "individual" | "family3" | "family7";

export const plans: { id: PlanId; label: string; price: number; members: number; features: string[] }[] = [
  { id: "free", label: "Free", price: 0, members: 1, features: ["Basic pet profiles", "Browse POPO Shop", "Purchase products", "Emergency contacts"] },
  { id: "individual", label: "Individual", price: 99, members: 1, features: ["Everything in Free", "Advanced activity tracking", "Personalized wellness plans", "AI pet care assistant"] },
  { id: "family3", label: "Family — 3 members", price: 249, members: 3, features: ["Everything in Individual", "Shared family organisation for 3 members"] },
  { id: "family7", label: "Family — 7 members", price: 449, members: 7, features: ["Everything in Individual", "Shared family organisation for 7 members"] },
];

export function planFor(user: any) {
  const id = (user?.subscriptionPlan as PlanId) || "free";
  return plans.find((plan) => plan.id === id) ?? plans[0];
}

export async function getSubscription(req: AuthRequest, res: Response) {
  const user = await store().get("users", req.user!._id);
  if (!user) return res.status(404).json({ message: "User not found" });
  const plan = planFor(user);
  return res.json({ plan: plan.id, label: plan.label, price: plan.price, members: plan.members, features: plan.features, premium: plan.id !== "free", plans });
}

export async function selectPlan(req: AuthRequest, res: Response) {
  const requested = String(req.body?.plan ?? "") as PlanId;
  const plan = plans.find((entry) => entry.id === requested);
  if (!plan) return res.status(400).json({ message: "Unknown subscription plan" });
  const user = await store().get("users", req.user!._id);
  if (!user) return res.status(404).json({ message: "User not found" });
  const updated = await store().update("users", user._id, { subscriptionPlan: plan.id });
  return res.json({
    plan: plan.id,
    label: plan.label,
    price: plan.price,
    members: plan.members,
    features: plan.features,
    premium: plan.id !== "free",
    plans,
    message: plan.id === "free" ? "Switched to the Free plan" : `Selected the ${plan.label} plan (demo, no payment taken)`,
    user: updated ? { subscriptionPlan: plan.id } : undefined,
  });
}

/** Premium-only activity insights. The server checks the saved plan, not the client. */
export async function premiumInsights(req: AuthRequest, res: Response) {
  const activities = (await store().list("activities")).filter((a) => a.ownerId === req.user!._id);
  const byType: Record<string, number> = {};
  const byPet: Record<string, number> = {};
  for (const activity of activities) {
    byType[activity.type] = (byType[activity.type] ?? 0) + 1;
    byPet[activity.petName] = (byPet[activity.petName] ?? 0) + 1;
  }
  return res.json({ total: activities.length, byType, byPet });
}
