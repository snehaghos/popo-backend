import { Response } from "express";
import { AuthRequest, Doc } from "../types";
import { store } from "../store";
import { hasOpenApplication, resolveApplicantUser } from "../utils/accounts";
import { issueTokens, publicUser } from "./authController";

/* --------------------------- Public discovery --------------------------- */

export async function listApprovedAmbulanceProviders(_req: AuthRequest, res: Response) {
  const profiles = await store().list("ambulanceProfiles");
  return res.json(
    profiles
      .filter((p) => p.status === "approved")
      .map((p) => ({
        _id: p._id,
        userId: p.userId,
        organizationName: p.organizationName,
        coverageArea: p.coverageArea,
        operatingHours: p.operatingHours,
        emergencyContact: p.emergencyContact,
        pricing: p.pricing ?? "",
      })),
  );
}

/* ------------------------- Partnership application ----------------------- */

export async function createApplication(req: AuthRequest, res: Response) {
  const body = req.body ?? {};
  const organizationName = String(body.organizationName ?? body.businessName ?? "").trim();
  const contactPerson = String(body.contactPerson ?? "").trim();
  const email = String(body.email ?? "").trim();
  const phone = String(body.phone ?? body.phoneNumber ?? "").trim();
  const address = String(body.address ?? "").trim();
  const coverageArea = String(body.coverageArea ?? "").trim();
  const operatingHours = String(body.operatingHours ?? "").trim();
  const emergencyContact = String(body.emergencyContact ?? body.emergencyPhone ?? "").trim();

  if (!organizationName || !contactPerson || !email || !phone || !address) {
    return res.status(400).json({ message: "Organization name, contact person, email, phone and business address are required" });
  }
  if (!coverageArea) {
    return res.status(400).json({ message: "Service coverage area is required" });
  }

  const account = await resolveApplicantUser({
    userId: req.user?._id,
    name: contactPerson,
    email,
    phone,
    password: body.password,
  });
  if (!account.ok) return res.status(account.status).json({ message: account.message });

  const existing = await hasOpenApplication(account.user._id, "ambulance");
  if (existing) return res.status(409).json({ message: "You already have an ambulance provider application" });

  const data = {
    organizationName,
    contactPerson,
    email,
    phone,
    address,
    coverageArea,
    vehicleDetails: String(body.vehicleDetails ?? "").trim(),
    vehicleCount: Math.max(0, Number(body.vehicleCount) || 0),
    vehicleTypes: Array.isArray(body.vehicleTypes) ? body.vehicleTypes : [],
    operatingHours,
    emergencyContact,
    services: Array.isArray(body.services) ? body.services : [],
    pricing: String(body.pricing ?? "").trim(),
    documents: Array.isArray(body.documents) ? body.documents : [],
    description: String(body.description ?? "").trim(),
    yearsInService: body.yearsInService ?? "",
    certifications: String(body.certifications ?? "").trim(),
    insurance: String(body.insurance ?? "").trim(),
    website: String(body.website ?? "").trim(),
  };

  const application = await store().create("partnerApplications", {
    type: "ambulance",
    userId: account.user._id,
    applicantEmail: account.user.email,
    applicantName: contactPerson,
    status: "pending",
    data,
    submittedAt: new Date().toISOString(),
    reviewNote: "",
  });

  await store().create("ambulanceProfiles", {
    ...data,
    userId: account.user._id,
    applicationId: application._id,
    status: "pending",
    available: false,
    rating: 0,
    reviewCount: 0,
  });

  // Sign the applicant in so they can track their review status right away.
  const tokens = await issueTokens(account.user);
  res.cookie("refreshToken", tokens.refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });

  return res.status(201).json({
    message: "Application submitted. POPO admin will review it soon.",
    application,
    accountCreated: account.created,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: publicUser(account.user),
  });
}

/* --------------------- Ambulance provider dashboard ---------------------- */

async function findAmbulanceProfile(req: AuthRequest): Promise<Doc | null> {
  const userId = req.user!._id;
  let profile = await store().findOne("ambulanceProfiles", (p) => p.userId === userId);
  if (!profile) {
    const app = await store().findOne("partnerApplications", (a) => a.userId === userId && a.type === "ambulance");
    if (app) profile = await store().findOne("ambulanceProfiles", (p) => p.applicationId === app._id);
  }
  return profile;
}

export async function getProfile(req: AuthRequest, res: Response) {
  const profile = await findAmbulanceProfile(req);
  if (!profile) return res.status(404).json({ message: "Ambulance profile not found" });
  return res.json(profile);
}

export async function updateProfile(req: AuthRequest, res: Response) {
  const profile = await findAmbulanceProfile(req);
  if (!profile) return res.status(404).json({ message: "Ambulance profile not found" });
  const body = req.body ?? {};
  const allowed = [
    "organizationName",
    "contactPerson",
    "phone",
    "address",
    "coverageArea",
    "operatingHours",
    "emergencyContact",
    "pricing",
    "description",
    "available",
  ];
  const patch: Record<string, any> = {};
  for (const key of allowed) if (key in body) patch[key] = body[key];
  const updated = await store().update("ambulanceProfiles", profile._id, patch);
  return res.json(updated);
}

export async function listVehicles(req: AuthRequest, res: Response) {
  const vehicles = await store().list("ambulanceVehicles");
  return res.json(vehicles.filter((v) => v.providerId === req.user!._id));
}

export async function createVehicle(req: AuthRequest, res: Response) {
  const { name, vehicleType, registrationNumber, capacity, available } = req.body ?? {};
  if (!name || !vehicleType) return res.status(400).json({ message: "Vehicle name and type are required" });
  const vehicle = await store().create("ambulanceVehicles", {
    providerId: req.user!._id,
    name: String(name).trim(),
    vehicleType: String(vehicleType).trim(),
    registrationNumber: String(registrationNumber ?? "").trim(),
    capacity: String(capacity ?? "").trim(),
    available: available !== false,
  });
  return res.status(201).json(vehicle);
}

export async function updateVehicle(req: AuthRequest, res: Response) {
  const vehicle = await store().get("ambulanceVehicles", String(req.params.id));
  if (!vehicle || vehicle.providerId !== req.user!._id) return res.status(404).json({ message: "Vehicle not found" });
  const body = req.body ?? {};
  const patch: Record<string, any> = {};
  for (const key of ["name", "vehicleType", "registrationNumber", "capacity", "available"]) {
    if (key in body) patch[key] = body[key];
  }
  const updated = await store().update("ambulanceVehicles", vehicle._id, patch);
  return res.json(updated);
}

export async function deleteVehicle(req: AuthRequest, res: Response) {
  const vehicle = await store().get("ambulanceVehicles", String(req.params.id));
  if (!vehicle || vehicle.providerId !== req.user!._id) return res.status(404).json({ message: "Vehicle not found" });
  await store().remove("ambulanceVehicles", vehicle._id);
  return res.json({ message: "Vehicle removed" });
}

export async function listRequests(req: AuthRequest, res: Response) {
  const requests = await store().list("ambulanceRequests");
  return res.json(
    requests
      .filter((r) => r.providerId === req.user!._id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  );
}

export async function updateRequestStatus(req: AuthRequest, res: Response) {
  const request = await store().get("ambulanceRequests", String(req.params.id));
  if (!request || request.providerId !== req.user!._id) return res.status(404).json({ message: "Request not found" });
  const status = String(req.body?.status ?? "");
  if (!["accepted", "declined", "completed", "cancelled"].includes(status)) {
    return res.status(400).json({ message: "Invalid request status" });
  }
  const updated = await store().update("ambulanceRequests", request._id, { status });
  return res.json(updated);
}

/* --------------------- Pet owner transport requests --------------------- */

export async function createTransportRequest(req: AuthRequest, res: Response) {
  const body = req.body ?? {};
  const providerId = String(body.providerId ?? "").trim();
  const petName = String(body.petName ?? "").trim();
  const pickup = String(body.pickup ?? "").trim();
  const dropoff = String(body.dropoff ?? "").trim();
  const phone = String(body.phone ?? "").trim();

  if (!providerId || !petName || !pickup || !dropoff || !phone) {
    return res.status(400).json({ message: "Provider, pet name, pickup, dropoff and contact phone are required" });
  }
  const profile = await store().findOne("ambulanceProfiles", (p) => p.userId === providerId || p._id === providerId);
  if (!profile || profile.status !== "approved") {
    return res.status(400).json({ message: "This ambulance provider is not approved yet" });
  }
  const request = await store().create("ambulanceRequests", {
    providerId: profile.userId,
    providerName: profile.organizationName,
    ownerId: req.user!._id,
    requesterName: req.user ? String(req.body?.requesterName ?? "") : "",
    petName,
    pickup,
    dropoff,
    phone,
    notes: String(body.notes ?? "").trim(),
    status: "pending",
    price: 0,
  });
  return res.status(201).json(request);
}

export async function listMyTransportRequests(req: AuthRequest, res: Response) {
  const requests = await store().list("ambulanceRequests");
  return res.json(
    requests
      .filter((r) => r.ownerId === req.user!._id)
      .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))),
  );
}

export async function getOverview(req: AuthRequest, res: Response) {
  const userId = req.user!._id;
  const [vehicles, requests, profile] = await Promise.all([
    store().list("ambulanceVehicles"),
    store().list("ambulanceRequests"),
    findAmbulanceProfile(req),
  ]);
  const ownVehicles = vehicles.filter((v) => v.providerId === userId);
  const ownRequests = requests.filter((r) => r.providerId === userId);
  const completed = ownRequests.filter((r) => r.status === "completed");
  return res.json({
    vehicles: ownVehicles.length,
    availableVehicles: ownVehicles.filter((v) => v.available !== false).length,
    totalRequests: ownRequests.length,
    pendingRequests: ownRequests.filter((r) => r.status === "pending").length,
    completedRequests: completed.length,
    revenue: completed.reduce((sum, r) => sum + (Number(r.price) || 0), 0),
    pricing: profile?.pricing ?? "",
  });
}
