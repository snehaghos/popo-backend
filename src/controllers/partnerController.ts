import { Response } from "express";
import { AuthRequest, Doc } from "../types";
import { store } from "../store";
import { serviceCategories, vetServiceValues } from "../data/catalog";
import {
  hasOpenApplication,
  resolveApplicantUser,
} from "../utils/accounts";
import { issueTokens, publicUser } from "./authController";

function sanitizeServices(services: Doc[], providerId: string) {
  return services.filter((s) => s.providerId === providerId);
}

/* --------------------------- Public discovery --------------------------- */

export async function listServiceCategories(_req: AuthRequest, res: Response) {
  return res.json(serviceCategories);
}

export async function listApprovedProviders(_req: AuthRequest, res: Response) {
  const [profiles, services] = await Promise.all([store().list("providerProfiles"), store().list("providerServices")]);
  const approved = profiles
    .filter((p) => p.status === "approved")
    .map((profile) => ({
      _id: profile._id,
      userId: profile.userId,
      providerName: profile.providerName,
      providerType: profile.providerType,
      about: profile.about ?? "",
      address: profile.address ?? "",
      serviceLocation: profile.serviceLocation ?? "",
      operatingHours: profile.operatingHours ?? "",
      categories: profile.categories ?? [],
      services: sanitizeServices(services, profile.userId).filter((s) => s.active !== false),
    }));
  return res.json(approved);
}

/* ------------------------- Partner applications -------------------------- */

const applicationCollections: Record<string, string> = {
  pet_care: "providerProfiles",
  ambulance: "ambulanceProfiles",
  employer: "employerProfiles",
};

export async function createProviderApplication(req: AuthRequest, res: Response) {
  const body = req.body ?? {};
  const providerName = String(body.providerName ?? "").trim();
  const providerType = body.providerType === "organization" ? "organization" : "individual";
  const contactPerson = String(body.contactPerson ?? "").trim();
  const email = String(body.email ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const address = String(body.address ?? "").trim();
  const serviceLocation = String(body.serviceLocation ?? "").trim();
  const categories: string[] = Array.isArray(body.categories) ? body.categories : [];

  if (!providerName || !contactPerson || !email || !phone || !address || !serviceLocation) {
    return res.status(400).json({ message: "Provider name, contact person, email, phone, address and service location are required" });
  }
  if (categories.length === 0) {
    return res.status(400).json({ message: "Select at least one service category" });
  }
  const validCategories = new Set(serviceCategories.map((c) => c.value as string));
  const cleanCategories = categories.filter((c) => validCategories.has(c));
  if (cleanCategories.length === 0) {
    return res.status(400).json({ message: "Select at least one valid service category" });
  }
  const offersVetServices = cleanCategories.some((c) => vetServiceValues.includes(c));
  if (offersVetServices && (!String(body.qualifications ?? "").trim() || !String(body.license ?? "").trim())) {
    return res.status(400).json({ message: "Professional qualifications and license details are required for veterinary services" });
  }

  const account = await resolveApplicantUser({
    userId: req.user?._id,
    name: contactPerson,
    email,
    phone,
    password: body.password,
  });
  if (!account.ok) return res.status(account.status).json({ message: account.message });

  const existing = await hasOpenApplication(account.user._id, "pet_care");
  if (existing) return res.status(409).json({ message: "You already have a pet care provider application" });

  const data = {
    providerName,
    providerType,
    contactPerson,
    email,
    phone,
    address,
    serviceLocation,
    categories: cleanCategories,
    qualifications: String(body.qualifications ?? "").trim(),
    license: String(body.license ?? "").trim(),
    operatingHours: String(body.operatingHours ?? "").trim(),
    documents: Array.isArray(body.documents) ? body.documents : [],
    about: String(body.about ?? "").trim(),
  };

  const application = await store().create("partnerApplications", {
    type: "pet_care",
    userId: account.user._id,
    applicantEmail: account.user.email,
    applicantName: contactPerson,
    status: "pending",
    data,
    submittedAt: new Date().toISOString(),
    reviewNote: "",
  });

  await store().create("providerProfiles", {
    ...data,
    userId: account.user._id,
    applicationId: application._id,
    status: "pending",
    availability: true,
    rating: 0,
    reviewCount: 0,
    pricingNotes: "",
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
    message: "Application submitted. POPO admin will review it soon.",
    application,
    accountCreated: account.created,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    user: publicUser(account.user),
  });
}

export async function myApplications(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ message: "Not signed in" });
  const apps = await store().list("partnerApplications");
  return res.json(apps.filter((a) => a.userId === req.user!._id));
}

/* -------------------- Pet care provider dashboard API -------------------- */

async function findProviderProfile(req: AuthRequest): Promise<Doc | null> {
  const userId = req.user!._id;
  let profile = await store().findOne("providerProfiles", (p) => p.userId === userId);
  if (!profile) {
    const application = await store().findOne("partnerApplications", (a) => a.userId === userId && a.type === "pet_care");
    if (application) {
      profile = await store().findOne("providerProfiles", (p) => p.applicationId === application._id);
    }
  }
  return profile;
}

export async function getProviderProfile(req: AuthRequest, res: Response) {
  const profile = await findProviderProfile(req);
  if (!profile) return res.status(404).json({ message: "Provider profile not found" });
  return res.json(profile);
}

export async function updateProviderProfile(req: AuthRequest, res: Response) {
  const profile = await findProviderProfile(req);
  if (!profile) return res.status(404).json({ message: "Provider profile not found" });
  const body = req.body ?? {};
  const allowed = [
    "providerName",
    "providerType",
    "contactPerson",
    "phone",
    "address",
    "serviceLocation",
    "operatingHours",
    "about",
    "qualifications",
    "license",
    "pricingNotes",
    "availability",
  ];
  const patch: Record<string, any> = {};
  for (const key of allowed) if (key in body) patch[key] = body[key];
  if (Array.isArray(body.categories)) {
    const validCategories = new Set(serviceCategories.map((c) => c.value as string));
    const clean = body.categories.filter((c: string) => validCategories.has(c));
    if (clean.length > 0) patch.categories = clean;
  }
  const updated = await store().update("providerProfiles", profile._id, patch);
  return res.json(updated);
}

export async function listProviderServices(req: AuthRequest, res: Response) {
  const userId = req.user!._id;
  const services = await store().list("providerServices");
  return res.json(services.filter((s) => s.providerId === userId));
}

export async function createProviderService(req: AuthRequest, res: Response) {
  const { name, category, description, price, durationMinutes } = req.body ?? {};
  if (!name || !category) return res.status(400).json({ message: "Service name and category are required" });
  const validCategories = new Set(serviceCategories.map((c) => c.value as string));
  if (!validCategories.has(String(category))) return res.status(400).json({ message: "Invalid service category" });

  // Providers may only add services in the categories approved for them.
  const profile = await findProviderProfile(req);
  if (!profile) return res.status(404).json({ message: "Provider profile not found" });
  if (!Array.isArray(profile.categories) || !profile.categories.includes(category)) {
    return res.status(403).json({ message: "This service category is not part of your approved services" });
  }

  const service = await store().create("providerServices", {
    providerId: req.user!._id,
    name: String(name).trim(),
    category,
    description: String(description ?? "").trim(),
    price: Math.max(0, Number(price) || 0),
    durationMinutes: Math.max(0, Number(durationMinutes) || 0),
    active: true,
  });
  return res.status(201).json(service);
}

export async function updateProviderService(req: AuthRequest, res: Response) {
  const service = await store().get("providerServices", String(req.params.id));
  if (!service || service.providerId !== req.user!._id) return res.status(404).json({ message: "Service not found" });
  const body = req.body ?? {};
  const patch: Record<string, any> = {};
  if ("name" in body && String(body.name).trim()) patch.name = String(body.name).trim();
  if ("description" in body) patch.description = String(body.description ?? "").trim();
  if ("price" in body) patch.price = Math.max(0, Number(body.price) || 0);
  if ("durationMinutes" in body) patch.durationMinutes = Math.max(0, Number(body.durationMinutes) || 0);
  if ("active" in body) patch.active = Boolean(body.active);
  const updated = await store().update("providerServices", service._id, patch);
  return res.json(updated);
}

export async function deleteProviderService(req: AuthRequest, res: Response) {
  const service = await store().get("providerServices", String(req.params.id));
  if (!service || service.providerId !== req.user!._id) return res.status(404).json({ message: "Service not found" });
  await store().remove("providerServices", service._id);
  return res.json({ message: "Service removed" });
}

export async function listProviderBookings(req: AuthRequest, res: Response) {
  const bookings = await store().list("providerBookings");
  return res.json(
    bookings
      .filter((b) => b.providerId === req.user!._id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  );
}

export async function updateProviderBookingStatus(req: AuthRequest, res: Response) {
  const booking = await store().get("providerBookings", String(req.params.id));
  if (!booking || booking.providerId !== req.user!._id) return res.status(404).json({ message: "Booking not found" });
  const status = String(req.body?.status ?? "");
  if (!["confirmed", "cancelled", "completed"].includes(status)) {
    return res.status(400).json({ message: "Invalid booking status" });
  }
  const updated = await store().update("providerBookings", booking._id, { status });
  return res.json(updated);
}

export async function getProviderOverview(req: AuthRequest, res: Response) {
  const userId = req.user!._id;
  const [services, bookings] = await Promise.all([
    store().list("providerServices"),
    store().list("providerBookings"),
  ]);
  const ownServices = services.filter((s) => s.providerId === userId);
  const ownBookings = bookings.filter((b) => b.providerId === userId);
  const completed = ownBookings.filter((b) => b.status === "completed");
  const revenue = completed.reduce((sum, b) => sum + (Number(b.price) || 0), 0);
  return res.json({
    services: ownServices.length,
    pendingBookings: ownBookings.filter((b) => b.status === "pending").length,
    totalBookings: ownBookings.length,
    completedBookings: completed.length,
    revenue,
    rating: 0,
    reviewCount: 0,
  });
}

/* ------------------------ Pet owner booking API ------------------------- */

export async function createBooking(req: AuthRequest, res: Response) {
  const { serviceId, petName, date, time, notes } = req.body ?? {};
  if (!serviceId || !petName || !date) {
    return res.status(400).json({ message: "Service, pet name and date are required" });
  }
  const service = await store().get("providerServices", String(serviceId));
  if (!service || service.active === false) return res.status(404).json({ message: "Service not found" });
  const profile = await store().findOne("providerProfiles", (p) => p.userId === service.providerId);
  if (!profile || profile.status !== "approved") {
    return res.status(400).json({ message: "This provider is not accepting bookings yet" });
  }
  const booking = await store().create("providerBookings", {
    providerId: service.providerId,
    serviceId: service._id,
    serviceName: service.name,
    ownerId: req.user!._id,
    petName: String(petName).trim(),
    date: String(date),
    time: String(time ?? ""),
    notes: String(notes ?? "").trim(),
    price: Number(service.price) || 0,
    status: "pending",
  });
  return res.status(201).json(booking);
}

export async function listMyBookings(req: AuthRequest, res: Response) {
  const bookings = await store().list("providerBookings");
  return res.json(
    bookings
      .filter((b) => b.ownerId === req.user!._id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  );
}
