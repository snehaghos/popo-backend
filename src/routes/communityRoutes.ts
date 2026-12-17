import { Router } from "express";
import { createPost, likePost, listPosts } from "../controllers/communityController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/posts", listPosts);
router.post("/posts", createPost);
router.post("/posts/:id/like", likePost);

export default router;
