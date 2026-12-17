import { Router } from "express";
import {
  createBooking,
  createProviderApplication,
  createProviderService,
  deleteProviderService,
  getProviderOverview,
  getProviderProfile,
  listApprovedProviders,
  listMyBookings,
  listProviderBookings,
  listProviderServices,
  listServiceCategories,
  myApplications,
  updateProviderBookingStatus,
  updateProviderProfile,
  updateProviderService,
} from "../controllers/partnerController";
import { authenticate, authorizeRoles, optionalAuth } from "../middleware/auth";

const router = Router();

/* Public pet care discovery */
router.get("/categories", listServiceCategories);
router.get("/", listApprovedProviders);
router.post("/applications", optionalAuth, createProviderApplication);

/* Signed-in users: their partner applications */
router.get("/my-applications", authenticate, myApplications);

/* Pet care provider dashboard */
const provider = Router();
provider.use(authenticate, authorizeRoles("pet_care_provider"));
provider.get("/profile", getProviderProfile);
provider.put("/profile", updateProviderProfile);
provider.get("/services", listProviderServices);
provider.post("/services", createProviderService);
provider.put("/services/:id", updateProviderService);
provider.delete("/services/:id", deleteProviderService);
provider.get("/bookings", listProviderBookings);
provider.patch("/bookings/:id", updateProviderBookingStatus);
provider.get("/overview", getProviderOverview);
router.use("/provider", provider);

/* Pet owner bookings */
router.post("/bookings", authenticate, authorizeRoles("pet_owner"), createBooking);
router.get("/bookings/mine", authenticate, authorizeRoles("pet_owner"), listMyBookings);

export default router;
