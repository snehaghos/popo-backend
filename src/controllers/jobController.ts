import { Response } from "express";
import { AuthRequest, Doc, Role } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";
import { jobCategories } from "../data/catalog";
import { hasOpenApplication, resolveApplicantUser } from "../utils/accounts";
import { issueTokens, publicUser, userRoles } from "./authController";

const RESUME_MAX_CHARS = 4_000_000;
const APPLICATION_STATUSES = ["under_review", "shortlisted", "interview", "internship", "hired", "rejected"];

/** Read a CV file sent as a data URL. Files are capped so the JSON store stays light. */
function readResume(body: Record<string, any>, fallback?: Record<string, any>) {
  const resumeName = String(body.resumeName ?? fallback?.resumeName ?? "").trim();
  let resumeData = typeof body.resumeData === "string" && body.resumeData ? body.resumeData : fallback?.resumeData ?? "";
  if (resumeData && !resumeData.startsWith("data:")) resumeData = "";
  const resumeMime = String(body.resumeMime ?? fallback?.resumeMime ?? "").trim();
  return { resumeName, resumeData, resumeMime, tooLarge: resumeData.length > RESUME_MAX_CHARS };
}

/** Never send stored CV data in list responses. Send hasResume instead. */
function stripResume(doc: Record<string, any>): Record<string, any> {
  const { resumeData, ...rest } = doc;
  return { ...rest, hasResume: Boolean(resumeData) };
}

/* ------------------------------ Public jobs ------------------------------ */

export async function listJobCategories(_req: AuthRequest, res: Response) {
  return res.json(jobCategories);
}

export async function listJobs(_req: AuthRequest, res: Response) {
  const jobs = await store().list("jobs");
  return res.json(
    jobs.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))),
  );
}

/* -------------------------- Careers onboarding --------------------------- */

export async function registerJobSeeker(req: AuthRequest, res: Response) {
  const body = req.body ?? {};
  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  if (!fullName || !email) return res.status(400).json({ message: "Full name and email are required" });
  const earlyResume = readResume(body);
  if (earlyResume.tooLarge) return res.status(400).json({ message: "CV file is too large. Please upload a file up to 3 MB." });

  const account = await resolveApplicantUser({
    userId: req.user?._id,
    name: fullName,
    email,
    phone,
    password: body.password,
  });
  if (!account.ok) return res.status(account.status).json({ message: account.message });

  const user = account.user;
  const roles = userRoles(user);
  if (!roles.includes("job_seeker")) roles.push("job_seeker");
  if (!roles.includes("pet_owner")) roles.unshift("pet_owner");
  const updatedUser = await store().update("users", user._id, { role: "job_seeker", roles, phone: user.phone || phone });

  const existingProfile = await store().findOne("jobSeekerProfiles", (p) => p.userId === user._id);
  const resume = readResume(body, existingProfile ?? undefined);
  if (resume.tooLarge) return res.status(400).json({ message: "CV file is too large. Please upload a file up to 3 MB." });
  const profileData = {
    userId: user._id,
    fullName,
    email: user.email,
    phone,
    location: String(body.location ?? "").trim(),
    headline: String(body.headline ?? "").trim(),
    qualifications: String(body.qualifications ?? "").trim(),
    experience: String(body.experience ?? "").trim(),
    skills: String(body.skills ?? "").trim(),
    bio: String(body.bio ?? "").trim(),
    resumeName: resume.resumeName,
    resumeData: resume.resumeData,
    resumeMime: resume.resumeMime,
  };

  if (existingProfile) {
    await store().update("jobSeekerProfiles", existingProfile._id, profileData);
  } else {
    await store().create("jobSeekerProfiles", profileData);
  }

  const tokens = await issueTokens(updatedUser ?? { ...user, role: "job_seeker", roles });
  res.cookie("refreshToken", tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
  return res.status(201).json({
    message: "Job seeker profile ready",
    accountCreated: account.created,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: publicUser(updatedUser ?? { ...user, role: "job_seeker", roles }),
  });
}

export async function applyAsEmployer(req: AuthRequest, res: Response) {
  const body = req.body ?? {};
  const organizationName = String(body.organizationName ?? "").trim();
  const contactPerson = String(body.contactPerson ?? "").trim();
  const email = String(body.email ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const address = String(body.address ?? "").trim();
  if (!organizationName || !contactPerson || !email || !phone || !address) {
    return res.status(400).json({ message: "Organization name, contact person, email, phone and address are required" });
  }

  const account = await resolveApplicantUser({
    userId: req.user?._id,
    name: contactPerson,
    email,
    phone,
    password: body.password,
  });
  if (!account.ok) return res.status(account.status).json({ message: account.message });

  const existing = await hasOpenApplication(account.user._id, "employer");
  if (existing) return res.status(409).json({ message: "You already have an employer access application" });

  const data = {
    organizationName,
    contactPerson,
    email: account.user.email,
    phone,
    address,
    website: String(body.website ?? "").trim(),
    description: String(body.description ?? "").trim(),
    industry: String(body.industry ?? "Pet care").trim(),
    documents: Array.isArray(body.documents) ? body.documents : [],
  };

  const application = await store().create("partnerApplications", {
    type: "employer",
    userId: account.user._id,
    applicantEmail: account.user.email,
    applicantName: contactPerson,
    status: "pending",
    data,
    submittedAt: new Date().toISOString(),
    reviewNote: "",
  });

  await store().create("employerProfiles", {
    ...data,
    userId: account.user._id,
    applicationId: application._id,
    status: "pending",
  });

  const tokens = await issueTokens(account.user);
  res.cookie("refreshToken", tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });

  return res.status(201).json({
    message: "Employer access application submitted. POPO admin will review it soon.",
    application,
    accountCreated: account.created,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: publicUser(account.user),
  });
}

/* ---------------------------- Job seeker API ----------------------------- */

export async function getJobSeekerProfile(req: AuthRequest, res: Response) {
  const profile = await store().findOne("jobSeekerProfiles", (p) => p.userId === req.user!._id);
  if (!profile) return res.json(null);
  return res.json(stripResume(profile));
}

export async function updateJobSeekerProfile(req: AuthRequest, res: Response) {
  const body = req.body ?? {};
  const existing = await store().findOne("jobSeekerProfiles", (p) => p.userId === req.user!._id);
  const allowed = ["fullName", "phone", "location", "headline", "qualifications", "experience", "skills", "bio", "resumeName"];
  const patch: Record<string, any> = {};
  for (const key of allowed) if (key in body) patch[key] = String(body[key] ?? "").trim();
  if (typeof body.resumeData === "string" || typeof body.resumeName === "string") {
    const resume = readResume(body, existing ?? undefined);
    if (resume.tooLarge) return res.status(400).json({ message: "CV file is too large. Please upload a file up to 3 MB." });
    patch.resumeName = resume.resumeName;
    patch.resumeData = resume.resumeData;
    patch.resumeMime = resume.resumeMime;
  }
  let saved: Doc;
  if (existing) {
    const updated = await store().update("jobSeekerProfiles", existing._id, patch);
    saved = updated ?? { ...existing, ...patch };
  } else {
    saved = await store().create("jobSeekerProfiles", { ...patch, userId: req.user!._id, email: "" });
  }
  const { resumeData, ...rest } = saved;
  return res.status(existing ? 200 : 201).json({ ...rest, hasResume: Boolean(resumeData) });
}

export async function listApplications(req: AuthRequest, res: Response) {
  const applications = await store().list("jobApplications");
  const own = applications.filter(
    (a) => a.applicantUserId === req.user!._id || a.ownerId === req.user!._id || (ownerId(req) === "demo" && a.ownerId === "demo"),
  );
  return res.json(
    own.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map((a) => stripResume(a)),
  );
}

export async function applyToJob(req: AuthRequest, res: Response) {
  const { jobId, coverLetter } = req.body ?? {};
  if (!jobId) return res.status(400).json({ message: "Job is required" });
  const job = await store().get("jobs", String(jobId));
  if (!job) return res.status(404).json({ message: "Job not found" });

  const applicantId = req.user!._id;
  const existing = await store().findOne(
    "jobApplications",
    (a) => a.jobId === jobId && (a.applicantUserId === applicantId || a.ownerId === applicantId),
  );
  if (existing) return res.status(409).json({ message: "You already applied for this job" });

  const profile = await store().findOne("jobSeekerProfiles", (p) => p.userId === applicantId);
  const resume = readResume(req.body ?? {}, profile ?? undefined);
  if (resume.tooLarge) return res.status(400).json({ message: "CV file is too large. Please upload a file up to 3 MB." });
  const user = await store().get("users", applicantId);
  const application = await store().create("jobApplications", {
    ownerId: applicantId,
    applicantUserId: applicantId,
    applicantName: profile?.fullName || user?.name || "",
    applicantEmail: user?.email || "",
    applicantHeadline: profile?.headline || "",
    applicantPhone: profile?.phone || user?.phone || "",
    jobId: String(jobId),
    jobTitle: job.title,
    company: job.company,
    employerId: job.employerId ?? null,
    coverLetter: String(coverLetter ?? ""),
    resumeName: resume.resumeName,
    resumeData: resume.resumeData,
    resumeMime: resume.resumeMime,
    status: "submitted",
    history: [{ status: "submitted", at: new Date().toISOString() }],
  });
  return res.status(201).json(stripResume(application));
}

/** Download a CV attached to an application. Only the applicant, the hiring employer, or admin can read it. */
export async function downloadResume(req: AuthRequest, res: Response) {
  const application = await store().get("jobApplications", String(req.params.id));
  if (!application) return res.status(404).json({ message: "Application not found" });
  const user = req.user!;
  const isApplicant = application.applicantUserId === user._id || application.ownerId === user._id;
  const job = await store().get("jobs", String(application.jobId));
  const isEmployer = job?.employerId === user._id || application.employerId === user._id;
  if (!isApplicant && !isEmployer && user.role !== "admin") {
    return res.status(403).json({ message: "Forbidden - you cannot view this CV" });
  }
  if (!application.resumeData) return res.status(404).json({ message: "No CV file was uploaded with this application" });
  return res.json({ resumeName: application.resumeName || "cv", resumeMime: application.resumeMime || "", resumeData: application.resumeData });
}

export async function listSavedJobs(req: AuthRequest, res: Response) {
  const saved = await store().list("savedJobs");
  const mine = saved.filter((s) => s.userId === req.user!._id);
  const jobs = await store().list("jobs");
  return res.json(
    mine
      .map((s) => jobs.find((j) => j._id === s.jobId))
      .filter(Boolean),
  );
}

export async function saveJob(req: AuthRequest, res: Response) {
  const jobId = String(req.body?.jobId ?? "");
  if (!jobId) return res.status(400).json({ message: "Job is required" });
  const job = await store().get("jobs", jobId);
  if (!job) return res.status(404).json({ message: "Job not found" });
  const existing = await store().findOne("savedJobs", (s) => s.userId === req.user!._id && s.jobId === jobId);
  if (existing) return res.json(existing);
  const saved = await store().create("savedJobs", { userId: req.user!._id, jobId });
  return res.status(201).json(saved);
}

export async function removeSavedJob(req: AuthRequest, res: Response) {
  const jobId = String(req.params.jobId);
  const existing = await store().findOne("savedJobs", (s) => s.userId === req.user!._id && s.jobId === jobId);
  if (existing) await store().remove("savedJobs", existing._id);
  return res.json({ message: "Removed from saved jobs" });
}

/* ----------------------------- Employer API ------------------------------ */

export async function getEmployerProfile(req: AuthRequest, res: Response) {
  const profile = await store().findOne("employerProfiles", (p) => p.userId === req.user!._id);
  if (!profile) return res.status(404).json({ message: "Employer profile not found" });
  return res.json(profile);
}

export async function updateEmployerProfile(req: AuthRequest, res: Response) {
  const profile = await store().findOne("employerProfiles", (p) => p.userId === req.user!._id);
  if (!profile) return res.status(404).json({ message: "Employer profile not found" });
  const body = req.body ?? {};
  const patch: Record<string, any> = {};
  for (const key of ["organizationName", "contactPerson", "phone", "address", "website", "description", "industry"]) {
    if (key in body) patch[key] = String(body[key] ?? "").trim();
  }
  const updated = await store().update("employerProfiles", profile._id, patch);
  return res.json(updated);
}

export async function listEmployerJobs(req: AuthRequest, res: Response) {
  const jobs = await store().list("jobs");
  return res.json(
    jobs
      .filter((j) => j.employerId === req.user!._id)
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))),
  );
}

export async function createEmployerJob(req: AuthRequest, res: Response) {
  const body = req.body ?? {};
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  if (!title || !description) return res.status(400).json({ message: "Job title and description are required" });
  const profile = await store().findOne("employerProfiles", (p) => p.userId === req.user!._id);
  const validCategories = new Set(jobCategories.map((c) => c.value as string));
  const category = validCategories.has(String(body.category)) ? String(body.category) : "animal_care_assistant";
  const toList = (value: unknown) =>
    Array.isArray(value)
      ? value.map((v) => String(v).trim()).filter(Boolean)
      : String(value ?? "")
          .split("\n")
          .map((v) => v.trim())
          .filter(Boolean);

  const job = await store().create("jobs", {
    title,
    company: profile?.organizationName || String(body.company ?? "").trim() || "POPO Partner",
    employerId: req.user!._id,
    location: String(body.location ?? "").trim() || "Not specified",
    type: String(body.type ?? "Full-time").trim() || "Full-time",
    salary: String(body.salary ?? "").trim() || "Not disclosed",
    posted: "Just now",
    description,
    requirements: toList(body.requirements),
    benefits: toList(body.benefits),
    category,
    remote: Boolean(body.remote),
    urgent: Boolean(body.urgent),
  });
  return res.status(201).json(job);
}

export async function updateEmployerJob(req: AuthRequest, res: Response) {
  const job = await store().get("jobs", String(req.params.id));
  if (!job || job.employerId !== req.user!._id) return res.status(404).json({ message: "Job not found" });
  const body = req.body ?? {};
  const patch: Record<string, any> = {};
  for (const key of ["title", "location", "type", "salary", "description", "category"]) {
    if (key in body) patch[key] = String(body[key] ?? "").trim();
  }
  for (const key of ["remote", "urgent"]) if (key in body) patch[key] = Boolean(body[key]);
  for (const key of ["requirements", "benefits"]) {
    if (key in body) {
      patch[key] = Array.isArray(body[key])
        ? body[key].map((v: unknown) => String(v).trim()).filter(Boolean)
        : String(body[key] ?? "")
            .split("\n")
            .map((v) => v.trim())
            .filter(Boolean);
    }
  }
  const updated = await store().update("jobs", job._id, patch);
  return res.json(updated);
}

export async function deleteEmployerJob(req: AuthRequest, res: Response) {
  const job = await store().get("jobs", String(req.params.id));
  if (!job || job.employerId !== req.user!._id) return res.status(404).json({ message: "Job not found" });
  await store().remove("jobs", job._id);
  return res.json({ message: "Job deleted" });
}

export async function listEmployerApplications(req: AuthRequest, res: Response) {
  const [jobs, applications, profiles, users] = await Promise.all([
    store().list("jobs"),
    store().list("jobApplications"),
    store().list("jobSeekerProfiles"),
    store().list("users"),
  ]);
  const ownJobIds = new Set(jobs.filter((j) => j.employerId === req.user!._id).map((j) => j._id));
  return res.json(
    applications
      .filter((a) => ownJobIds.has(a.jobId) || a.employerId === req.user!._id)
      .map((a) => {
        const profile = profiles.find((p) => p.userId === a.applicantUserId);
        const user = users.find((u) => u._id === a.applicantUserId);
        return {
          ...stripResume(a),
          candidate: {
            name: profile?.fullName || a.applicantName || user?.name || "Candidate",
            email: user?.email || a.applicantEmail || "",
            phone: profile?.phone || user?.phone || "",
            headline: profile?.headline || "",
            location: profile?.location || "",
            qualifications: profile?.qualifications || "",
            experience: profile?.experience || "",
            skills: profile?.skills || "",
            resumeName: a.resumeName || profile?.resumeName || "",
          },
        };
      })
      .sort((a: any, b: any) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))),
  );
}

export async function updateEmployerApplicationStatus(req: AuthRequest, res: Response) {
  const application = await store().get("jobApplications", String(req.params.id));
  if (!application) return res.status(404).json({ message: "Application not found" });
  const job = await store().get("jobs", application.jobId);
  const ownsJob = job?.employerId === req.user!._id || application.employerId === req.user!._id;
  if (!ownsJob) return res.status(404).json({ message: "Application not found" });
  const status = String(req.body?.status ?? "");
  if (!APPLICATION_STATUSES.includes(status)) {
    return res.status(400).json({ message: "Invalid application status" });
  }
  const history = Array.isArray(application.history) ? application.history : [];
  const updated = await store().update("jobApplications", application._id, {
    status,
    history: [...history, { status, at: new Date().toISOString() }],
  });
  return res.json(updated ? stripResume(updated) : updated);
}
