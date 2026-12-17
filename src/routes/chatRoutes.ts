import { Router } from "express";
import { chat } from "../controllers/chatController";
import { optionalAuth } from "../middleware/auth";

const router = Router();

router.post("/", optionalAuth, chat);

export default router;
