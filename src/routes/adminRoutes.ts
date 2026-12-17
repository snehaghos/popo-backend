import { Router } from "express";
import { getStats, listApplications, listUsers, reviewApplication } from "../controllers/adminController";
import { authenticate, authorizeRoles } from "../middleware/auth";

const router = Router();
router.use(authenticate, authorizeRoles("admin"));

router.get("/stats", getStats);
router.get("/applications", listApplications);
router.patch("/applications/:id", reviewApplication);
router.get("/users", listUsers);

export default router;
