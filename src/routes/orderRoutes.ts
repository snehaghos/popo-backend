import { Router } from "express";
import { createOrder, listOrders } from "../controllers/orderController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/", listOrders);
router.post("/", createOrder);

export default router;
