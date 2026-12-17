import { Router } from "express";
import {
  createApplication,
  createVehicle,
  deleteVehicle,
  getOverview,
  getProfile,
  listApprovedAmbulanceProviders,
  listRequests,
  listVehicles,
  updateProfile,
  updateRequestStatus,
  updateVehicle,
} from "../controllers/ambulanceController";
import { authenticate, authorizeRoles, optionalAuth } from "../middleware/auth";

const router = Router();

/* Public */
router.get("/providers", listApprovedAmbulanceProviders);
router.post("/applications", optionalAuth, createApplication);

/* Approved ambulance provider dashboard */
const provider = Router();
provider.use(authenticate, authorizeRoles("ambulance_provider"));
provider.get("/profile", getProfile);
provider.put("/profile", updateProfile);
provider.get("/vehicles", listVehicles);
provider.post("/vehicles", createVehicle);
provider.put("/vehicles/:id", updateVehicle);
provider.delete("/vehicles/:id", deleteVehicle);
provider.get("/requests", listRequests);
provider.patch("/requests/:id", updateRequestStatus);
provider.get("/overview", getOverview);
router.use("/provider", provider);

export default router;
