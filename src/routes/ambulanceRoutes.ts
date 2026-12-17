import { Router } from "express";
import { createApplication, listApplications } from "../controllers/ambulanceController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/applications", listApplications);
router.post("/applications", createApplication);

export default router;
