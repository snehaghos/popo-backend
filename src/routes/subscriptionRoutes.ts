import { Router } from "express";
import { getSubscription, premiumInsights, selectPlan } from "../controllers/subscriptionController";
import { authenticate, authorizeRoles, requirePremium } from "../middleware/auth";

const router = Router();
router.use(authenticate);

router.get("/", getSubscription);
router.post("/select", authorizeRoles("pet_owner"), selectPlan);
router.get("/insights", authorizeRoles("pet_owner"), requirePremium, premiumInsights);

export default router;
