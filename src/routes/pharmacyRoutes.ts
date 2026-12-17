import { Router } from "express";
import {
  createPharmacyOrder,
  listPharmacies,
  listPharmacyOrders,
  updatePharmacyOrderStatus,
} from "../controllers/pharmacyController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/pharmacies", listPharmacies);
router.get("/orders", listPharmacyOrders);
router.post("/orders", createPharmacyOrder);
router.patch("/orders/:id/status", updatePharmacyOrderStatus);

export default router;
