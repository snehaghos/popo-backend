import { Router } from "express";
import {
  applyAsEmployer,
  applyToJob,
  downloadResume,
  createEmployerJob,
  deleteEmployerJob,
  getEmployerProfile,
  getJobSeekerProfile,
  listApplications,
  listEmployerApplications,
  listEmployerJobs,
  listJobCategories,
  listJobs,
  listSavedJobs,
  registerJobSeeker,
  removeSavedJob,
  saveJob,
  updateEmployerApplicationStatus,
  updateEmployerJob,
  updateEmployerProfile,
  updateJobSeekerProfile,
} from "../controllers/jobController";
import { authenticate, authorizeRoles, optionalAuth } from "../middleware/auth";

const router = Router();

/* Public careers routes */
router.get("/jobs", listJobs);
router.get("/careers/categories", listJobCategories);
router.post("/careers/job-seeker/register", optionalAuth, registerJobSeeker);
router.post("/careers/employer/applications", optionalAuth, applyAsEmployer);

/* Job applications (job seeker) */
router.get("/applications", authenticate, authorizeRoles("job_seeker"), listApplications);
router.post("/applications", authenticate, authorizeRoles("job_seeker"), applyToJob);
router.get("/applications/:id/resume", authenticate, downloadResume);

/* Job seeker dashboard */
const seeker = Router();
seeker.use(authenticate, authorizeRoles("job_seeker"));
seeker.get("/profile", getJobSeekerProfile);
seeker.put("/profile", updateJobSeekerProfile);
seeker.get("/saved-jobs", listSavedJobs);
seeker.post("/saved-jobs", saveJob);
seeker.delete("/saved-jobs/:jobId", removeSavedJob);
router.use("/job-seeker", seeker);

/* Employer dashboard */
const employer = Router();
employer.use(authenticate, authorizeRoles("employer"));
employer.get("/profile", getEmployerProfile);
employer.put("/profile", updateEmployerProfile);
employer.get("/jobs", listEmployerJobs);
employer.post("/jobs", createEmployerJob);
employer.put("/jobs/:id", updateEmployerJob);
employer.delete("/jobs/:id", deleteEmployerJob);
employer.get("/applications", listEmployerApplications);
employer.patch("/applications/:id", updateEmployerApplicationStatus);
router.use("/employer", employer);

export default router;
