import { Router } from "express";
import { applyToJob, listApplications, listJobs } from "../controllers/jobController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/jobs", listJobs);
router.get("/applications", listApplications);
router.post("/applications", applyToJob);

export default router;
