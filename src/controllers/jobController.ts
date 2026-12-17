import { Response } from "express";
import { AuthRequest } from "../types";
import { store } from "../store";
import { ownerId } from "../middleware/auth";

export async function listJobs(_req: AuthRequest, res: Response) {
  return res.json(await store().list("jobs"));
}

export async function listApplications(req: AuthRequest, res: Response) {
  const scope = ownerId(req);
  const applications = (await store().list("jobApplications")).filter((a) => a.ownerId === scope);
  return res.json(applications);
}

export async function applyToJob(req: AuthRequest, res: Response) {
  const { jobId, coverLetter, resumeName } = req.body ?? {};
  if (!jobId) return res.status(400).json({ message: "Job is required" });
  const job = await store().get("jobs", jobId);
  if (!job) return res.status(404).json({ message: "Job not found" });

  const existing = await store().findOne(
    "jobApplications",
    (a) => a.jobId === jobId && a.ownerId === ownerId(req),
  );
  if (existing) return res.status(400).json({ message: "You already applied for this job" });

  const application = await store().create("jobApplications", {
    ownerId: ownerId(req),
    jobId,
    jobTitle: job.title,
    company: job.company,
    coverLetter: coverLetter || "",
    resumeName: resumeName || "",
    status: "submitted",
  });
  return res.status(201).json(application);
}
