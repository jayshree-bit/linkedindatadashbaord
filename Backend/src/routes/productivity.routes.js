import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import * as productivity from "../controllers/productivity.controller.js";

const router = Router();
router.use(authenticate);
router.get("/employees", authorize("productivity", "view"), productivity.employees);
router.get("/overview", authorize("productivity", "view"), productivity.overview);
router.get("/targets", authorize("productivity", "view"), productivity.targets);
router.post("/targets/bulk", authorize("productivity", "edit"), productivity.createTargetsForAll);
router.post("/targets", authorize("productivity", "edit"), productivity.createTarget);
router.put("/targets/:id", authorize("productivity", "edit"), productivity.updateTarget);
router.get("/reports/monthly", authorize("productivity", "view"), productivity.monthlyReports);
router.get("/reports/yearly", authorize("productivity", "view"), productivity.yearlyReports);
router.get("/export", authorize("productivity", "view"), productivity.exportReport);

export default router;
