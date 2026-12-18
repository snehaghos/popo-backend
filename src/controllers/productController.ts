import { Response } from "express";
import crypto from "node:crypto";
import { AuthRequest, Doc } from "../types";
import { store } from "../store";

function findProduct(key: string): Promise<Doc | null> {
  return store().findOne("products", (p) => p.id === key || p._id === key);
}

export async function listProducts(req: AuthRequest, res: Response) {
  const { category, q, sort } = req.query as Record<string, string | undefined>;
  let products = await store().list("products");
  if (category && category !== "All") products = products.filter((p) => p.category === category);
  if (q) {
    const query = q.trim().toLowerCase();
    products = products.filter(
      (p) =>
        String(p.name).toLowerCase().includes(query) ||
        String(p.blurb).toLowerCase().includes(query) ||
        String(p.category).toLowerCase().includes(query),
    );
  }
  products.sort((a, b) => {
    if (sort === "price-low") return a.price - b.price;
    if (sort === "price-high") return b.price - a.price;
    if (sort === "rating") return b.rating - a.rating;
    return b.reviews - a.reviews;
  });
  return res.json(products);
}

export async function getProduct(req: AuthRequest, res: Response) {
  const key = String(req.params.productId);
  const product = await findProduct(key);
  if (!product) return res.status(404).json({ message: "Product not found" });
  return res.json(product);
}

function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  return String(value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function readProductFields(
  body: Record<string, any>,
  existing?: Doc,
): { error: string; fields?: undefined } | { error?: undefined; fields: Record<string, any> } {
  const name = body.name !== undefined ? String(body.name).trim() : String(existing?.name ?? "");
  const category = body.category !== undefined ? String(body.category).trim() : String(existing?.category ?? "");
  const price = body.price !== undefined ? Number(body.price) : Number(existing?.price ?? 0);
  const oldPriceRaw = body.oldPrice !== undefined ? body.oldPrice : existing?.oldPrice;
  const oldPrice = oldPriceRaw === "" || oldPriceRaw === null || oldPriceRaw === undefined ? undefined : Number(oldPriceRaw);

  if (!name || !category) return { error: "Product name and category are required" };
  if (!Number.isFinite(price) || price < 0) return { error: "Price must be a valid positive number" };
  if (oldPrice !== undefined && (!Number.isFinite(oldPrice) || oldPrice < 0)) return { error: "Old price must be a valid number" };

  const fields: Record<string, any> = {
    name,
    category,
    price,
    oldPrice,
    stock: body.stock !== undefined ? Math.max(0, Math.floor(Number(body.stock) || 0)) : Number(existing?.stock ?? 0),
    rating: body.rating !== undefined ? Math.min(5, Math.max(0, Number(body.rating) || 0)) : Number(existing?.rating ?? 0),
    reviews: body.reviews !== undefined ? Math.max(0, Math.floor(Number(body.reviews) || 0)) : Number(existing?.reviews ?? 0),
    image: body.image !== undefined ? String(body.image).trim() : String(existing?.image ?? "/images/shop/bed.jpg"),
    emoji: body.emoji !== undefined ? String(body.emoji).trim() : String(existing?.emoji ?? "🛍️"),
    blurb: body.blurb !== undefined ? String(body.blurb).trim() : String(existing?.blurb ?? ""),
    description: body.description !== undefined ? String(body.description).trim() : String(existing?.description ?? ""),
    features: body.features !== undefined ? toList(body.features) : Array.isArray(existing?.features) ? existing!.features : [],
    badge: body.badge !== undefined ? String(body.badge).trim() : String(existing?.badge ?? ""),
  };
  if (!fields.image) fields.image = "/images/shop/bed.jpg";
  if (!fields.oldPrice) delete fields.oldPrice;
  return { fields };
}

export async function createProduct(req: AuthRequest, res: Response) {
  const result = readProductFields(req.body ?? {});
  if (result.error) return res.status(400).json({ message: result.error });
  const slugBase = String(result.fields!.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "product";
  const id = `${slugBase}-${crypto.randomBytes(3).toString("hex")}`;
  const product = await store().create("products", { id, ...result.fields, createdAt: new Date().toISOString() });
  return res.status(201).json(product);
}

export async function updateProduct(req: AuthRequest, res: Response) {
  const product = await findProduct(String(req.params.id));
  if (!product) return res.status(404).json({ message: "Product not found" });
  const result = readProductFields(req.body ?? {}, product);
  if (result.error) return res.status(400).json({ message: result.error });
  const patch = { ...result.fields };
  if (result.fields!.oldPrice === undefined) patch.oldPrice = undefined;
  if (patch.oldPrice === undefined) delete patch.oldPrice;
  const updated = await store().update("products", product._id, patch);
  return res.json(updated);
}

export async function deleteProduct(req: AuthRequest, res: Response) {
  const product = await findProduct(String(req.params.id));
  if (!product) return res.status(404).json({ message: "Product not found" });
  await store().remove("products", product._id);
  return res.json({ message: "Product removed" });
}
