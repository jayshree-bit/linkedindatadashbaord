import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import * as users from "../controllers/user.controller.js";
import * as data from "../controllers/data.controller.js";
import multer from 'multer';
import { importProspectsExcel, getImportStatus, getDashboard } from '../controllers/data.controller.js';
import {
  downloadCompanyImportTemplate,
  importCompaniesExcel,
  getCompanyImportStatus,
} from '../controllers/companyImport.controller.js';
import * as rawImport from '../controllers/rawImport.controller.js';
import * as cdqa from '../controllers/cdqa.controller.js';
import * as abm from '../controllers/abm.controller.js';
import { getUserActivities } from "../controllers/userActivity.controller.js";
import { userActivityLogger } from "../middleware/userActivityLogger.js";
import productivityRoutes from "./productivity.routes.js";
import { uploadProfilePhoto } from "../middleware/profileUpload.js";
import qualityConsoleRoutes from "./qualityConsole.routes.js";
import qualityManagementRoutes from "./qualityManagement.routes.js";


const r = Router();
r.use(authenticate);
r.use(userActivityLogger);
r.use(authenticate); // everything below needs a valid token
r.use("/productivity", productivityRoutes);
r.use("/quality-console", qualityConsoleRoutes);
r.use("/quality-management", qualityManagementRoutes);
//User Activity routes  
r.get(
  "/user-activities",
  authorize("user", "view"),
  getUserActivities
);

// User manager (needs "user" permission)
r.get("/users", authorize("user", "view"), users.getUsers);
r.get("/roles", authorize("user", "view"), users.getRoles);
r.post("/users", authorize("user", "edit"), users.addUser);
r.put("/users/:id", authorize("user", "edit"), users.editUser);
r.put(
  "/users/:id/profile-photo",
  authorize("user", "edit"),
  uploadProfilePhoto,
  users.updateUserProfilePhoto,
);
r.delete("/users/:id", authorize("user", "edit"), users.removeUser);
r.put("/roles/:id", authorize("user", "edit"), users.editRole);
r.put(
  "/users/me/profile",
  authorize("user", "view"),
  users.updateMyProfile
);
// Prospect / company: GET => view permission, other methods => edit permission
const resource = (req) => req.params.resource;
const action = (req) => (req.method === "GET" ? "view" : "edit");
r.get("/data/company/:id", authorize("company", "view"), data.getCompanyById);
r.get(
  "/data/prospect/:id/details",
  authorize("prospect", "view"),
  data.getProspectDetails,
);
r.get("/data/:resource", authorize(resource, action), data.getAll);
r.get(
  "/company/domain-history",
  authorize("company", "view"),
  data.getCompanyDomainHistory
);
r.get("/data/:resource/export", authorize(resource, action), data.exportExcel);
r.get("/data/:resource/export-start", authorize(resource, action), data.startExport);
r.get("/data/:resource/export-status/:jobId", authorize(resource, action), data.exportStatus);
r.get("/data/:resource/export-file/:jobId", authorize(resource, action), data.exportFile);
r.post("/data/cdqa", authorize("cdqa", "edit"), cdqa.createCdqa);
r.post("/data/cd", authorize("cd", "edit"), cdqa.createCd);
r.post("/data/abm", authorize("abm", "edit"), abm.createAbm);
r.post("/data/:resource", authorize(resource, action), data.add);
r.put("/data/cdqa/:id", authorize("cdqa", "edit"), cdqa.updateCdqa);
r.put("/data/cd/:id", authorize("cd", "edit"), cdqa.updateCd);
r.put("/data/abm/:id", authorize("abm", "edit"), abm.updateAbm);
r.put("/data/:resource/:id", authorize(resource, action), data.edit);
r.delete("/data/:resource/:id", authorize(resource, action), data.del);
r.get(
  "/data/:resource/distinct/:field",
  authorize(resource, action),
  data.distinctValues
);
r.get(
  "/dashboard-stats",
  authorize("prospect", "view"),
  data.getProspectDashboardStats
);
r.get(
  "/dashboard",
  authorize("dashboard", "view"),
  getDashboard
);
r.post("/:resource/update-linkedin",authorize("prospect", "view"), data.updateLinkedinProfiles);
r.get("/update-linkedin/:jobId", authorize("prospect", "view"),data.linkedinUpdateStatus);
r.get(
  "/prospect/linkedin-auto-update/status",
  authorize("prospect", "view"),
  data.linkedinAutoUpdateStatus
);
const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!/\.xlsx$/i.test(file.originalname)) {
      return cb(new Error("Upload an .xlsx file."));
    }
    cb(null, true);
  },
});
r.post('/data/prospect/company-list', excelUpload.single('file'), data.uploadCompanyList);
r.get('/prospect/company-list/sample', data.companyListSample);

r.post(
  "/data/prospect/import-excel",
  authorize("prospect", "edit"),
  excelUpload.single("file"),
  importProspectsExcel,
);

r.post(
  "/data/cdqa/import-excel",
  authorize("cdqa", "edit"),
  excelUpload.single("file"),
  cdqa.importCdqaExcel,
);
r.post(
  "/data/cd/import-excel",
  authorize("cd", "edit"),
  excelUpload.single("file"),
  cdqa.importCdExcel,
);
r.get(
  "/data/cdqa/import-template",
  authorize("cdqa", "edit"),
  cdqa.downloadCdqaImportTemplate,
);
r.get(
  "/data/cd/import-template",
  authorize("cd", "edit"),
  cdqa.downloadCdImportTemplate,
);
r.post(
  "/data/abm/import-excel",
  authorize("abm", "edit"),
  excelUpload.single("file"),
  abm.importAbmExcel,
);
r.get(
  "/data/abm/import-template",
  authorize("abm", "edit"),
  abm.downloadAbmImportTemplate,
);

r.get(
  "/data/prospect/import-excel/:jobId",
  authorize("prospect", "edit"),
  getImportStatus,
);

r.post(
  '/data/company/import-excel',
  authorize('company', 'edit'),
  excelUpload.single('file'),
  importCompaniesExcel
);

r.get(
  '/data/company/import-template',
  authorize('company', 'edit'),
  downloadCompanyImportTemplate
);

r.get(
  '/data/company/import-excel/:jobId',
  authorize('company', 'edit'),
  getCompanyImportStatus
);

r.post(
  '/data/:resource/import-raw',
  authorize(resource, 'edit'),
  excelUpload.single('file'),
  rawImport.startRawImport
);
r.get(
  '/data/:resource/import-raw/:jobId',
  authorize(resource, 'edit'),
  rawImport.getRawImportStatus
);
r.get(
  '/data/:resource/raw/imports',
  authorize(resource, 'view'),
  rawImport.getRawImports
);
r.get(
  '/data/:resource/raw/export',
  authorize(resource, 'view'),
  rawImport.exportRawExcel
);
r.get(
  '/data/:resource/raw/distinct/:field',
  authorize(resource, 'view'),
  rawImport.getRawDistinctValues
);
r.get(
  '/data/:resource/raw',
  authorize(resource, 'view'),
  rawImport.getRawRows
);

r.get('/prospect/linkedin-logs', data.getLinkedinLogs);
r.get(
  '/prospect/linkedin-logs/report',
  authorize('prospect', 'view'),
  data.getLinkedinStatusReport
);
r.get(
  '/prospect/linkedin-logs/report/export',
  authorize('prospect', 'view'),
  data.exportLinkedinStatusReport
);
r.get('/prospect/linkedin-logs/export', data.exportLinkedinLogs);

r.post('/prospect/delete', authorize('prospect', 'edit'), data.deleteProspects);
r.get('/disqualified-list', data.getDisqualifiedList);
export default r;
