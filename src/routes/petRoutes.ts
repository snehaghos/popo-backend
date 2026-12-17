import { Router } from "express";
import { createPet, deletePet, getPet, listPets, updatePet } from "../controllers/petController";
import { optionalAuth } from "../middleware/auth";

const router = Router();
router.use(optionalAuth);

router.get("/", listPets);
router.post("/", createPet);
router.get("/:id", getPet);
router.put("/:id", updatePet);
router.delete("/:id", deletePet);

export default router;
