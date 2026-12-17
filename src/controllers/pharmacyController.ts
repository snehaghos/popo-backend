import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

const statuses = ["requested", "processing", "ready", "delivered"];

export async function listPharmacies(_req: AuthRequest, res: Response) {
  return res.json(await store().list("pharmacies"));
}

export async function listPharmacyOrders(req: AuthRequest, res: Response) {
  const scope = ownerId(req);
  const orders = (await store().list("pharmacyOrders")).filter((o) => o.ownerId === scope);
  // Progress order status automatically over time: 3s -> processing, 8s -> ready.
  for (const order of orders) {
    if (order.status === "delivered" || order.status === "ready") continue;
    const age = Date.now() - new Date(order.createdAt ?? 0).getTime();
    const next = age > 8000 ? "ready" : age > 3000 ? "processing" : "requested";
    if (next !== order.status) {
      await store().update("pharmacyOrders", order._id, { status: next });
      order.status = next;
    }
  }
  orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return res.json(orders);
}

export async function createPharmacyOrder(req: AuthRequest, res: Response) {
  const { petName, medicineName, pharmacy } = req.body ?? {};
  if (!petName || !medicineName) {
    return res.status(400).json({ message: "Pet name and medicine name are required" });
  }
  const now = new Date();
  const order = await store().create("pharmacyOrders", {
    ...req.body,
    ownerId: ownerId(req),
    status: "requested",
    orderDate: now.toLocaleDateString(),
    estimatedReady: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000).toLocaleDateString(),
    pharmacy: pharmacy || "",
  });
  return res.status(201).json(order);
}

export async function updatePharmacyOrderStatus(req: AuthRequest, res: Response) {
  const { status } = req.body ?? {};
  if (!statuses.includes(status)) return res.status(400).json({ message: "Invalid status" });
  const order = await store().get("pharmacyOrders", String(req.params.id));
  if (!order || order.ownerId !== ownerId(req)) return res.status(404).json({ message: "Order not found" });
  const updated = await store().update("pharmacyOrders", order._id, { status });
  return res.json(updated);
}
