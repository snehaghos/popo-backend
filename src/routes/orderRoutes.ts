import { Router } from "express";
import { createOrder, listOrders } from "../controllers/orderController";
import { authenticate } from "../middleware/auth";

const router = Router();
router.use(authenticate);

router.get("/", listOrders);
router.post("/", createOrder);

export default router;
