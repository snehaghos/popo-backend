import { Router } from "express";
import { createDonation } from "../controllers/donationController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.post("/", createDonation);

export default router;
