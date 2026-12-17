import { Router } from "express";
import { getProduct, listProducts } from "../controllers/productController";

const router = Router();

router.get("/", listProducts);
router.get("/:productId", getProduct);

export default router;
