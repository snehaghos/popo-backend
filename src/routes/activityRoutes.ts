import { Router } from "express";
import { createActivity, listActivities } from "../controllers/activityController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/", listActivities);
router.post("/", createActivity);

export default router;
