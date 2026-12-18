import { Response } from "express";
import { AuthRequest, Role } from "../types";
import { store } from "../store";
import { applicationStatuses, roleForApplicationType } from "../data/catalog";
import { userRoles } from "./authController";

export async function getStats(_req: AuthRequest, res: Response) {
  const [users, pets, orders, posts, ambulances, jobs, applications, partnerApplications, providers] = await Promise.all([
    store().list("users"),
    store().list("pets"),
    store().list("orders"),
    store().list("posts"),
    store().list("ambulanceApplications"),
    store().list("jobs"),
    store().list("jobApplications"),
    store().list("partnerApplications"),
    store().list("providerProfiles"),
  ]);

  const revenue = orders.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const recentOrders = [...orders]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5)
    .map((order) => ({
      id: order.orderId,
      customer: order.customer?.name ?? "Guest",
      items: order.itemCount ?? 0,
      total: `$${(Number(order.total) || 0).toFixed(2)}`,
      status: order.status ?? "Processing",
    }));

  const pendingApplications = partnerApplications.filter((a) => a.status === "pending" || a.status === "under_review").length;
  const approvedProviders = providers.filter((p) => p.status === "approved").length;

  return res.json({
    stats: [
      { label: "Pet parents", value: String(users.length), change: "+8.2%" },
      { label: "Pets registered", value: String(pets.length), change: "+5.4%" },
      { label: "Orders this month", value: String(orders.length), change: "+12.1%" },
      { label: "Revenue", value: `$${revenue.toFixed(2)}`, change: "+9.8%" },
    ],
    recentOrders,
    wins: [
      { emoji: "🛍️", text: `${orders.length} order${orders.length === 1 ? "" : "s"} placed with a treat sample` },
      { emoji: "🐾", text: `${pets.length} pet${pets.length === 1 ? "" : "s"} with a profile` },
      { emoji: "💬", text: `${posts.length} community post${posts.length === 1 ? "" : "s"} shared` },
      { emoji: "🤝", text: `${approvedProviders} approved pet care partner${approvedProviders === 1 ? "" : "s"}` },
      { emoji: "📋", text: `${pendingApplications} partner application${pendingApplications === 1 ? "" : "s"} waiting for review` },
      { emoji: "💼", text: `${jobs.length} open job${jobs.length === 1 ? "" : "s"} · ${applications.length} application${applications.length === 1 ? "" : "s"}` },
    ],
  });
}

export async function listApplications(req: AuthRequest, res: Response) {
  const type = typeof req.query.type === "string" ? req.query.type : undefined;
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  let applications = await store().list("partnerApplications");
  if (type) applications = applications.filter((a) => a.type === type);
  if (status) applications = applications.filter((a) => a.status === status);
  applications.sort((a, b) => String(b.submittedAt ?? b.createdAt ?? "").localeCompare(String(a.submittedAt ?? a.createdAt ?? "")));
  return res.json(applications);
}

export async function reviewApplication(req: AuthRequest, res: Response) {
  const application = await store().get("partnerApplications", String(req.params.id));
  if (!application) return res.status(404).json({ message: "Application not found" });
  const status = String(req.body?.status ?? "");
  if (!(applicationStatuses as readonly string[]).includes(status)) {
    return res.status(400).json({ message: "Invalid application status" });
  }
  const reviewNote = String(req.body?.reviewNote ?? "").trim();

  const updated = await store().update("partnerApplications", application._id, {
    status,
    reviewNote,
    reviewedAt: new Date().toISOString(),
    reviewedBy: req.user?._id,
  });

  const profileCollection =
    application.type === "pet_care"
      ? "providerProfiles"
      : application.type === "ambulance"
        ? "ambulanceProfiles"
        : "employerProfiles";

  const profile =
    (await store().findOne(profileCollection, (p) => p.applicationId === application._id)) ??
    (await store().findOne(profileCollection, (p) => p.userId === application.userId));
  if (profile) {
    await store().update(profileCollection, profile._id, { status });
  }

  const user = application.userId ? await store().get("users", application.userId) : null;

  if (status === "approved" && user) {
    const role = roleForApplicationType[application.type] as Role | undefined;
    if (role) {
      const roles = userRoles(user);
      if (!roles.includes(role)) roles.push(role);
      await store().update("users", user._id, { role, roles, status: "active" });
    }
  }

  if (status === "suspended" && user) {
    const role = roleForApplicationType[application.type] as Role | undefined;
    if (role) {
      const roles = userRoles(user).filter((r) => r !== role);
      const nextRole: Role = roles.includes("pet_owner") ? "pet_owner" : (roles[0] ?? "pet_owner");
      await store().update("users", user._id, { role: nextRole, roles });
    }
  }

  return res.json({ message: `Application marked as ${status.replace("_", " ")}`, application: updated });
}

/* ----------------------- Careers administration ------------------------- */

export async function listAllJobs(_req: AuthRequest, res: Response) {
  const jobs = await store().list("jobs");
  return res.json(jobs.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))));
}

export async function listJobApplications(_req: AuthRequest, res: Response) {
  const [applications, profiles, users, jobs] = await Promise.all([
    store().list("jobApplications"),
    store().list("jobSeekerProfiles"),
    store().list("users"),
    store().list("jobs"),
  ]);
  return res.json(
    applications
      .map((a) => {
        const profile = profiles.find((p) => p.userId === a.applicantUserId);
        const user = users.find((u) => u._id === a.applicantUserId);
        const job = jobs.find((j) => j._id === a.jobId);
        const { resumeData, ...rest } = a;
        return {
          ...rest,
          hasResume: Boolean(resumeData),
          jobTitle: a.jobTitle || job?.title || "Job",
          company: a.company || job?.company || "",
          jobType: job?.type || "",
          candidate: {
            name: profile?.fullName || a.applicantName || user?.name || "Candidate",
            email: user?.email || a.applicantEmail || "",
            phone: profile?.phone || user?.phone || a.applicantPhone || "",
            headline: profile?.headline || a.applicantHeadline || "",
            location: profile?.location || "",
            qualifications: profile?.qualifications || "",
            experience: profile?.experience || "",
            skills: profile?.skills || "",
            resumeName: a.resumeName || profile?.resumeName || "",
          },
        };
      })
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))),
  );
}

export async function updateJobApplicationStatus(req: AuthRequest, res: Response) {
  const application = await store().get("jobApplications", String(req.params.id));
  if (!application) return res.status(404).json({ message: "Application not found" });
  const status = String(req.body?.status ?? "");
  if (!["under_review", "shortlisted", "interview", "internship", "hired", "rejected"].includes(status)) {
    return res.status(400).json({ message: "Invalid application status" });
  }
  const history = Array.isArray(application.history) ? application.history : [];
  const updated = await store().update("jobApplications", application._id, {
    status,
    history: [...history, { status, at: new Date().toISOString() }],
  });
  const { resumeData, ...rest } = updated ?? application;
  return res.json({ ...rest, hasResume: Boolean(resumeData) });
}

export async function listUsers(_req: AuthRequest, res: Response) {
  const users = await store().list("users");
  return res.json(
    users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      phone: u.phone ?? "",
      role: u.role,
      roles: userRoles(u),
      status: u.status ?? "active",
    })),
  );
}
