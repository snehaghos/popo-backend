import { Response } from "express";
import crypto from "node:crypto";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

export async function createOrder(req: AuthRequest, res: Response) {
  const { items, customer, payment, promo } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "Cart is empty" });
  }
  if (!customer?.name || !customer?.email || !customer?.address || !customer?.city || !customer?.zip) {
    return res.status(400).json({ message: "Delivery details are incomplete" });
  }

  const products = await store().list("products");
  const lines = [];
  let subtotal = 0;
  for (const item of items) {
    const product = products.find((p) => p.id === item.productId || p._id === item.productId);
    if (!product) return res.status(400).json({ message: `Product not found: ${item.productId}` });
    const quantity = Math.max(1, Number(item.quantity) || 1);
    subtotal += product.price * quantity;
    lines.push({ productId: product.id ?? product._id, name: product.name, price: product.price, quantity });
  }

  const discount = String(promo ?? "").trim().toUpperCase() === "POPO10" ? subtotal * 0.1 : 0;
  const shipping = subtotal > 60 ? 0 : 5.5;
  const total = Math.max(0, subtotal - discount) + shipping;
  const orderCode = `POPO-${Math.floor(1000 + Math.random() * 9000)}`;

  const order = await store().create("orders", {
    orderId: orderCode,
    ownerId: ownerId(req),
    items: lines,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    customer,
    payment: payment || "card",
    promo: discount > 0 ? "POPO10" : null,
    subtotal,
    discount,
    shipping,
    total,
    status: "Processing",
  });

  return res.status(201).json({ orderId: orderCode, order });
}

export async function listOrders(req: AuthRequest, res: Response) {
  const scope = ownerId(req);
  const orders = (await store().list("orders"))
    .filter((o) => o.ownerId === scope)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return res.json(orders);
}

/* ------------------------- Admin order management ------------------------ */

export const ORDER_STATUSES = ["Processing", "Packed", "Shipped", "Delivered", "Cancelled"];

export async function listAllOrders(_req: AuthRequest, res: Response) {
  const orders = (await store().list("orders")).sort((a, b) =>
    String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")),
  );
  return res.json(orders);
}

export async function updateOrderStatus(req: AuthRequest, res: Response) {
  const order = await store().get("orders", String(req.params.id));
  if (!order) return res.status(404).json({ message: "Order not found" });
  const status = String(req.body?.status ?? "");
  if (!ORDER_STATUSES.includes(status)) {
    return res.status(400).json({ message: "Invalid order status" });
  }
  const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const updated = await store().update("orders", order._id, {
    status,
    statusHistory: [...history, { status, at: new Date().toISOString() }],
  });
  return res.json(updated);
}
