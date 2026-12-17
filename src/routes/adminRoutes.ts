import { Router } from "express";
import { getStats } from "../controllers/adminController";
import { authenticate, authorizeRoles } from "../middleware/auth";

const router = Router();

router.get("/stats", authenticate, authorizeRoles("admin"), getStats);

export default router;
