import { Router } from "express";
import { login, logout, me, refreshToken, register, switchRole, updateProfile } from "../controllers/authController";
import { authenticate } from "../middleware/auth";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.post("/refresh-token", refreshToken);
router.post("/logout", logout);
router.get("/me", authenticate, me);
router.put("/profile", authenticate, updateProfile);
router.post("/switch-role", authenticate, switchRole);

export default router;
