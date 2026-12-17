import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

export async function listPosts(_req: AuthRequest, res: Response) {
  const posts = (await store().list("posts")).sort((a, b) =>
    String(b.createdAt).localeCompare(String(a.createdAt)),
  );
  return res.json(posts);
}

export async function createPost(req: AuthRequest, res: Response) {
  const { content, tags, media } = req.body ?? {};
  if (!content || !String(content).trim()) {
    return res.status(400).json({ message: "Post content is required" });
  }

  let user = { name: "Demo User", avatar: "/images/per2.jpg", location: "Your location" };
  const scope = ownerId(req);
  const account = scope !== "demo" ? await store().get("users", scope) : null;
  if (account) user = { ...user, name: account.name };

  const post = await store().create("posts", {
    authorId: scope,
    user,
    content: String(content).trim(),
    media: media?.url ? { type: media.type === "video" ? "video" : "image", url: media.url } : null,
    tags: Array.isArray(tags) ? tags.slice(0, 3) : [],
    likes: 0,
    comments: 0,
    shares: 0,
    timestamp: "Just now",
  });
  return res.status(201).json(post);
}

export async function likePost(req: AuthRequest, res: Response) {
  const post = await store().get("posts", String(req.params.id));
  if (!post) return res.status(404).json({ message: "Post not found" });
  const updated = await store().update("posts", post._id, { likes: (post.likes || 0) + 1 });
  return res.json(updated);
}
