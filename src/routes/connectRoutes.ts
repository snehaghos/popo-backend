import { Router } from "express";
import { connectOwner, listOwners, sendMessage } from "../controllers/connectController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/owners", listOwners);
router.post("/messages", sendMessage);
router.post("/connections", connectOwner);

export default router;
