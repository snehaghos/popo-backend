import { Router } from "express";
import { createReminder, deleteReminder, listReminders, updateReminder } from "../controllers/reminderController";
import { authenticate, authorizeRoles } from "../middleware/auth";

const router = Router();
router.use(authenticate, authorizeRoles("pet_owner"));

router.get("/", listReminders);
router.post("/", createReminder);
router.put("/:id", updateReminder);
router.delete("/:id", deleteReminder);

export default router;
