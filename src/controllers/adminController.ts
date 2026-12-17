import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";

export async function getStats(_req: AuthRequest, res: Response) {
  const [users, pets, orders, posts, ambulances, jobs, applications] = await Promise.all([
    store().list("users"),
    store().list("pets"),
    store().list("orders"),
    store().list("posts"),
    store().list("ambulanceApplications"),
    store().list("jobs"),
    store().list("jobApplications"),
  ]);

  const revenue = orders.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const recentOrders = [...orders]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5)
    .map((order) => ({
      id: order.orderId,
      customer: order.customer?.name ?? "Guest",
      items: order.itemCount ?? 0,
      total: `$${(Number(order.total) || 0).toFixed(2)}`,
      status: order.status ?? "Processing",
    }));

  return res.json({
    stats: [
      { label: "Pet parents", value: String(users.length), change: "+8.2%" },
      { label: "Pets registered", value: String(pets.length), change: "+5.4%" },
      { label: "Orders this month", value: String(orders.length), change: "+12.1%" },
      { label: "Revenue", value: `$${revenue.toFixed(2)}`, change: "+9.8%" },
    ],
    recentOrders,
    wins: [
      { emoji: "🛍️", text: `${orders.length} order${orders.length === 1 ? "" : "s"} placed with a treat sample` },
      { emoji: "🐾", text: `${pets.length} pet${pets.length === 1 ? "" : "s"} with a profile` },
      { emoji: "💬", text: `${posts.length} community post${posts.length === 1 ? "" : "s"} shared` },
      { emoji: "🚑", text: `${ambulances.length} ambulance partner application${ambulances.length === 1 ? "" : "s"}` },
      { emoji: "💼", text: `${jobs.length} open job${jobs.length === 1 ? "" : "s"} · ${applications.length} application${applications.length === 1 ? "" : "s"}` },
    ],
  });
}
