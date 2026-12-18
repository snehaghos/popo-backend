import { Router } from "express";
import {
  getStats,
  listAllJobs,
  listApplications,
  listJobApplications,
  listUsers,
  reviewApplication,
  updateJobApplicationStatus,
} from "../controllers/adminController";
import { createProduct, deleteProduct, updateProduct } from "../controllers/productController";
import { listAllOrders, updateOrderStatus } from "../controllers/orderController";
import { authenticate, authorizeRoles } from "../middleware/auth";

const router = Router();
router.use(authenticate, authorizeRoles("admin"));

/* Overview and partner applications */
router.get("/stats", getStats);
router.get("/applications", listApplications);
router.patch("/applications/:id", reviewApplication);
router.get("/users", listUsers);

/* E-commerce management: products and orders */
router.post("/products", createProduct);
router.put("/products/:id", updateProduct);
router.delete("/products/:id", deleteProduct);
router.get("/orders", listAllOrders);
router.patch("/orders/:id", updateOrderStatus);

/* Careers management: jobs and applications */
router.get("/jobs", listAllJobs);
router.get("/job-applications", listJobApplications);
router.patch("/job-applications/:id", updateJobApplicationStatus);

export default router;
