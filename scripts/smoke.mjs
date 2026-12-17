const BASE = process.env.BASE_URL || "http://localhost:5000/api";
const stamp = Date.now();
let passed = 0;
let failed = 0;

async function req(method, path, body, token) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function check(name, condition, detail = "") {
  if (condition) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    failed++;
    console.log(`FAIL: ${name} ${detail}`);
  }
}

async function main() {
  // 1. Pet owner registration, role injection blocked
  const ownerEmail = `owner_${stamp}@test.com`;
  const reg = await req("POST", "/auth/register", {
    name: "Test Owner",
    email: ownerEmail,
    phone: "555-0100",
    password: "secret123",
    confirmPassword: "secret123",
    acceptedTerms: true,
    role: "admin",
    roles: ["admin"],
  });
  check("register pet owner", reg.status === 201 && reg.data?.user?.role === "pet_owner", JSON.stringify(reg));
  check("register returns token", !!reg.data?.accessToken);

  // 2. Duplicate email
  const dup = await req("POST", "/auth/register", {
    name: "Test Owner 2",
    email: ownerEmail.toUpperCase(),
    phone: "555-0101",
    password: "secret123",
    acceptedTerms: true,
  });
  check("duplicate email rejected", dup.status === 409, JSON.stringify(dup));

  // 3. Invalid login
  const badLogin = await req("POST", "/auth/login", { email: ownerEmail, password: "wrongpass" });
  check("invalid login rejected", badLogin.status === 401, JSON.stringify(badLogin));

  // 4. Valid login + me + pets
  const login = await req("POST", "/auth/login", { email: ownerEmail, password: "secret123" });
  check("valid login", login.status === 200 && login.data?.user?.role === "pet_owner");
  const ownerToken = login.data?.accessToken;
  const me = await req("GET", "/auth/me", null, ownerToken);
  check("me returns user", me.status === 200 && me.data?.user?.email === ownerEmail);
  const pets = await req("GET", "/pets", null, ownerToken);
  check("pet owner has starter pets", pets.status === 200 && Array.isArray(pets.data) && pets.data.length > 0);

  // 5. Protected routes
  const noAuth = await req("GET", "/pets", null);
  const noAuthAdmin = await req("GET", "/admin/stats", null);
  check("guest pet list is demo scope (existing public route)", noAuth.status === 200);
  check("admin route blocked without auth", noAuthAdmin.status === 401, JSON.stringify(noAuthAdmin));
  const ownerAdmin = await req("GET", "/admin/stats", null, ownerToken);
  check("admin route blocked for pet owner", ownerAdmin.status === 403, JSON.stringify(ownerAdmin));

  // 6. Provider application (new account)
  const providerEmail = `provider_${stamp}@test.com`;
  const provApply = await req("POST", "/providers/applications", {
    providerName: "Happy Paws Clinic",
    providerType: "organization",
    contactPerson: "Dr. Test",
    email: providerEmail,
    phone: "555-0200",
    address: "1 Clinic Road",
    serviceLocation: "Central City",
    categories: ["veterinary_consultation", "grooming"],
    qualifications: "DVM",
    license: "VET-1234",
    operatingHours: "Mon-Sat 9-6",
    password: "secret123",
  });
  check("provider application created", provApply.status === 201 && provApply.data?.application?.status === "pending", JSON.stringify(provApply));

  const provLoginBefore = await req("POST", "/auth/login", { email: providerEmail, password: "secret123" });
  check("pending provider logs in as pet owner", provLoginBefore.status === 200 && provLoginBefore.data?.user?.role === "pet_owner");
  const provTokenBefore = provLoginBefore.data?.accessToken;
  const pendingDash = await req("GET", "/providers/provider/profile", null, provTokenBefore);
  check("pending applicant blocked from provider dashboard", pendingDash.status === 403, JSON.stringify(pendingDash));
  const myApps = await req("GET", "/providers/my-applications", null, provTokenBefore);
  check("applicant can view own application status", myApps.status === 200 && myApps.data?.[0]?.status === "pending");

  // 7. Admin review + approve
  const adminLogin = await req("POST", "/auth/login", { email: "admin@popo.com", password: "admin1234" });
  check("demo admin login", adminLogin.status === 200 && adminLogin.data?.user?.role === "admin", JSON.stringify(adminLogin));
  const adminToken = adminLogin.data?.accessToken;
  const apps = await req("GET", "/admin/applications", null, adminToken);
  const provApp = (apps.data || []).find((a) => a.applicantEmail === providerEmail);
  check("admin sees provider application", !!provApp);
  const approve = await req("PATCH", `/admin/applications/${provApp?._id}`, { status: "approved", reviewNote: "Verified" }, adminToken);
  check("admin approves provider", approve.status === 200 && approve.data?.application?.status === "approved", JSON.stringify(approve));

  // 8. Approved provider login + service + public discovery
  const provLogin = await req("POST", "/auth/login", { email: providerEmail, password: "secret123" });
  check("approved provider logs in with provider role", provLogin.status === 200 && provLogin.data?.user?.role === "pet_care_provider", JSON.stringify(provLogin));
  const provToken = provLogin.data?.accessToken;
  const provProfile = await req("GET", "/providers/provider/profile", null, provToken);
  check("provider profile loads", provProfile.status === 200 && provProfile.data?.providerName === "Happy Paws Clinic");
  const badService = await req("POST", "/providers/provider/services", { name: "Illegal", category: "dog_walking", price: 10 }, provToken);
  check("provider cannot add unapproved category", badService.status === 403, JSON.stringify(badService));
  const service = await req("POST", "/providers/provider/services", { name: "Grooming Session", category: "grooming", price: 45, durationMinutes: 60 }, provToken);
  check("provider creates service", service.status === 201);
  const publicProviders = await req("GET", "/providers");
  const discovered = (publicProviders.data || []).find((p) => p.providerName === "Happy Paws Clinic");
  check("approved provider is publicly discoverable", !!discovered && discovered.services?.length === 1);

  // 9. Owner booking
  const booking = await req("POST", "/providers/bookings", { serviceId: service.data?._id, petName: "Buddy", date: "2026-12-25", time: "10:00" }, ownerToken);
  check("pet owner books service", booking.status === 201 && booking.data?.status === "pending", JSON.stringify(booking));
  const provBookings = await req("GET", "/providers/provider/bookings", null, provToken);
  check("provider sees booking", provBookings.status === 200 && provBookings.data?.length === 1);
  const confirm = await req("PATCH", `/providers/provider/bookings/${booking.data?._id}`, { status: "confirmed" }, provToken);
  check("provider confirms booking", confirm.status === 200 && confirm.data?.status === "confirmed");

  // 10. Ambulance application + approval + dashboard
  const ambEmail = `amb_${stamp}@test.com`;
  const ambApply = await req("POST", "/ambulance/applications", {
    organizationName: "Fast Paws Transport",
    contactPerson: "Amb Test",
    email: ambEmail,
    phone: "555-0300",
    address: "2 Transport Ave",
    coverageArea: "City and 30 miles",
    operatingHours: "24/7",
    emergencyContact: "555-0399",
    password: "secret123",
  });
  check("ambulance application created", ambApply.status === 201 && ambApply.data?.application?.type === "ambulance", JSON.stringify(ambApply));
  const allApps = await req("GET", "/admin/applications?type=ambulance", null, adminToken);
  const ambApp = (allApps.data || []).find((a) => a.applicantEmail === ambEmail);
  const ambApprove = await req("PATCH", `/admin/applications/${ambApp?._id}`, { status: "approved" }, adminToken);
  check("admin approves ambulance", ambApprove.status === 200);
  const ambLogin = await req("POST", "/auth/login", { email: ambEmail, password: "secret123" });
  check("ambulance provider role after approval", ambLogin.data?.user?.role === "ambulance_provider", JSON.stringify(ambLogin.data));
  const ambToken = ambLogin.data?.accessToken;
  const vehicle = await req("POST", "/ambulance/provider/vehicles", { name: "Unit 1", vehicleType: "Standard ambulance" }, ambToken);
  check("ambulance provider adds vehicle", vehicle.status === 201);
  const ambOverview = await req("GET", "/ambulance/provider/overview", null, ambToken);
  check("ambulance overview works", ambOverview.status === 200 && ambOverview.data?.vehicles === 1, JSON.stringify(ambOverview.data));

  // 11. Job seeker registration + apply + save
  const jsEmail = `seeker_${stamp}@test.com`;
  const jsReg = await req("POST", "/careers/job-seeker/register", {
    fullName: "Job Seeker",
    email: jsEmail,
    phone: "555-0400",
    password: "secret123",
    headline: "Vet assistant",
    qualifications: "Cert IV",
    experience: "2 years",
    skills: "Animal handling",
    resumeName: "cv.pdf",
  });
  check("job seeker registered with role", jsReg.status === 201 && jsReg.data?.user?.role === "job_seeker", JSON.stringify(jsReg));
  const jsToken = jsReg.data?.accessToken;
  const jobs = await req("GET", "/jobs");
  check("jobs list public", jobs.status === 200 && jobs.data?.length > 0);
  const apply = await req("POST", "/applications", { jobId: jobs.data[0]._id, coverLetter: "Hire me", resumeName: "cv.pdf" }, jsToken);
  check("job seeker applies", apply.status === 201, JSON.stringify(apply));
  const dupApply = await req("POST", "/applications", { jobId: jobs.data[0]._id, coverLetter: "again" }, jsToken);
  check("duplicate job application blocked", dupApply.status === 409, JSON.stringify(dupApply));
  const myApplications = await req("GET", "/applications", null, jsToken);
  check("job seeker sees applications", myApplications.status === 200 && myApplications.data?.length === 1);
  const save = await req("POST", "/job-seeker/saved-jobs", { jobId: jobs.data[1]._id }, jsToken);
  check("job seeker saves job", save.status === 201);
  const savedList = await req("GET", "/job-seeker/saved-jobs", null, jsToken);
  check("saved jobs list", savedList.status === 200 && savedList.data?.length === 1);

  // 12. Employer application with existing approved provider account
  const empApply = await req("POST", "/careers/employer/applications", {
    organizationName: "Happy Paws Clinic",
    contactPerson: "Dr. Test",
    email: providerEmail,
    phone: "555-0200",
    address: "1 Clinic Road",
  }, provToken);
  check("existing partner applies for employer access", empApply.status === 201 && empApply.data?.accountCreated === false, JSON.stringify(empApply));
  const empApps = await req("GET", "/admin/applications?type=employer", null, adminToken);
  const empApp = (empApps.data || []).find((a) => a.applicantEmail === providerEmail);
  await req("PATCH", `/admin/applications/${empApp?._id}`, { status: "approved" }, adminToken);
  const empLogin = await req("POST", "/auth/login", { email: providerEmail, password: "secret123" });
  check("multi-role user keeps approved roles", empLogin.data?.user?.role === "employer" && empLogin.data?.user?.roles?.includes("pet_care_provider"), JSON.stringify(empLogin.data?.user));
  const empToken = empLogin.data?.accessToken;
  const switchBack = await req("POST", "/auth/switch-role", { role: "pet_care_provider" }, empToken);
  check("workspace switcher works for approved role", switchBack.status === 200 && switchBack.data?.user?.role === "pet_care_provider");
  const illegalSwitch = await req("POST", "/auth/switch-role", { role: "admin" }, empToken);
  check("workspace switch blocks unapproved role", illegalSwitch.status === 403, JSON.stringify(illegalSwitch));
  const empJob = await req("POST", "/employer/jobs", {
    title: "Veterinary Assistant",
    category: "veterinary_assistant",
    type: "Full-time",
    location: "Central City",
    salary: "$40k",
    description: "Help our clinic",
    requirements: "Cert IV\nAnimal handling",
    benefits: "Health insurance",
  }, empToken);
  check("employer creates job", empJob.status === 201 && empJob.data?.employerId, JSON.stringify(empJob));
  const apply2 = await req("POST", "/applications", { jobId: empJob.data?._id, coverLetter: "Interested" }, jsToken);
  check("job seeker applies to employer job", apply2.status === 201, JSON.stringify(apply2));
  const empAppList = await req("GET", "/employer/applications", null, empToken);
  check("employer sees application with candidate", empAppList.status === 200 && empAppList.data?.[0]?.candidate?.name === "Job Seeker", JSON.stringify(empAppList.data));
  const shortlist = await req("PATCH", `/employer/applications/${apply2.data?._id}`, { status: "shortlisted" }, empToken);
  check("employer shortlists candidate", shortlist.status === 200 && shortlist.data?.status === "shortlisted");

  // 13. Reject flow
  const rejEmail = `rej_${stamp}@test.com`;
  const rejApply = await req("POST", "/ambulance/applications", {
    organizationName: "Reject Co",
    contactPerson: "Rej Test",
    email: rejEmail,
    phone: "555-0500",
    address: "3 Road",
    coverageArea: "Area",
    emergencyContact: "555-0599",
    password: "secret123",
  });
  const rejApps = await req("GET", "/admin/applications?type=ambulance", null, adminToken);
  const rejApp = (rejApps.data || []).find((a) => a.applicantEmail === rejEmail);
  const rejected = await req("PATCH", `/admin/applications/${rejApp?._id}`, { status: "rejected", reviewNote: "Missing license" }, adminToken);
  check("admin rejects application", rejected.status === 200 && rejected.data?.application?.status === "rejected");
  const rejLogin = await req("POST", "/auth/login", { email: rejEmail, password: "secret123" });
  check("rejected applicant keeps pet owner role", rejLogin.data?.user?.role === "pet_owner", JSON.stringify(rejLogin.data?.user));

  // 14. Emergency contacts
  const contact = await req("POST", "/emergency-contacts", { name: "Dr. Vet", phone: "555-0600", relationship: "Veterinarian", notifyByEmail: true }, ownerToken);
  check("pet owner adds emergency contact", contact.status === 201);
  const contacts = await req("GET", "/emergency-contacts", null, ownerToken);
  check("emergency contacts listed", contacts.status === 200 && contacts.data?.length === 1);
  const deleteContact = await req("DELETE", `/emergency-contacts/${contact.data?._id}`, null, ownerToken);
  check("emergency contact removed", deleteContact.status === 200);

  // 15. Logout invalidates refresh token
  const logout = await req("POST", "/auth/logout", { refreshToken: login.data?.refreshToken });
  check("logout succeeds", logout.status === 200);
  const afterLogout = await req("POST", "/auth/refresh-token", { refreshToken: login.data?.refreshToken });
  check("old refresh token rejected after logout", afterLogout.status === 403, JSON.stringify(afterLogout));

  // 16. Existing e-commerce still works
  const products = await req("GET", "/products");
  check("products list works", products.status === 200 && products.data?.length > 0);
  const order = await req("POST", "/orders", {
    items: [{ productId: products.data[0].id ?? products.data[0]._id, quantity: 1 }],
    customer: { name: "Test Owner", email: ownerEmail, address: "1 Street", city: "City", zip: "10001" },
    payment: "cod",
  }, ownerToken);
  check("order creation works", order.status === 201 && !!order.data?.orderId, JSON.stringify(order));

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("SMOKE TEST ERROR", err);
  process.exit(1);
});
