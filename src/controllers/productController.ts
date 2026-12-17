import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";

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
  const product = await store().findOne("products", (p) => p.id === key || p._id === key);
  if (!product) return res.status(404).json({ message: "Product not found" });
  return res.json(product);
}
