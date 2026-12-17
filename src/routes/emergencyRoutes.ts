import { Router } from "express";
import { createContact, deleteContact, listContacts, updateContact } from "../controllers/emergencyController";
import { authenticate, authorizeRoles } from "../middleware/auth";

const router = Router();
router.use(authenticate, authorizeRoles("pet_owner"));

router.get("/", listContacts);
router.post("/", createContact);
router.put("/:id", updateContact);
router.delete("/:id", deleteContact);

export default router;
