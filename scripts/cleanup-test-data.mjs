import "dotenv/config";
import mongoose from "mongoose";

const uri = process.env.MONGO_URI || "mongodb://localhost:27017/popo";
await mongoose.connect(uri);

const db = mongoose.connection.db;
const testMatch = { email: /@test\.com$/ };
const testUsers = await db.collection("users").find(testMatch).toArray();
const testIds = testUsers.map((u) => String(u._id));
const testEmails = testUsers.map((u) => u.email);

const idFilter = (field) => ({
  $or: [
    { [field]: { $in: testIds } },
    { [field]: { $in: testUsers.map((u) => u._id) } },
  ],
});

await db.collection("providerBookings").deleteMany({
  $or: [{ ownerId: { $in: testIds } }, { providerId: { $in: testIds } }],
});
const providerEmails = testEmails;
const providerProfiles = await db.collection("providerProfiles").find({ email: { $in: providerEmails } }).toArray();
const providerUserIds = providerProfiles.map((p) => p.userId);
await db.collection("providerServices").deleteMany({ providerId: { $in: [...testIds, ...providerUserIds] } });
await db.collection("providerProfiles").deleteMany({ email: { $in: providerEmails } });

const ambProfiles = await db.collection("ambulanceProfiles").find({ email: { $in: providerEmails } }).toArray();
await db.collection("ambulanceVehicles").deleteMany({ providerId: { $in: [...testIds, ...ambProfiles.map((p) => p.userId)] } });
await db.collection("ambulanceProfiles").deleteMany({ email: { $in: providerEmails } });
await db.collection("ambulanceRequests").deleteMany({ providerId: { $in: testIds }, ownerId: { $in: testIds } });

const employerProfiles = await db.collection("employerProfiles").find({ email: { $in: providerEmails } }).toArray();
const employerUserIds = employerProfiles.map((p) => p.userId);
const testJobs = await db.collection("jobs").find({ employerId: { $in: [...testIds, ...employerUserIds] } }).toArray();
const testJobIds = testJobs.map((j) => String(j._id));
await db.collection("jobApplications").deleteMany({
  $or: [
    { applicantUserId: { $in: testIds } },
    { ownerId: { $in: testIds } },
    { jobId: { $in: testJobIds } },
  ],
});
await db.collection("savedJobs").deleteMany({ userId: { $in: testIds } });
await db.collection("jobs").deleteMany({ employerId: { $in: [...testIds, ...employerUserIds] } });
await db.collection("jobSeekerProfiles").deleteMany({ userId: { $in: testIds } });
await db.collection("employerProfiles").deleteMany({ email: { $in: providerEmails } });
await db.collection("emergencyContacts").deleteMany({ ownerId: { $in: testIds } });
await db.collection("pets").deleteMany({ ownerId: { $in: testIds } });
await db.collection("orders").deleteMany({ ownerId: { $in: testIds } });
await db.collection("partnerApplications").deleteMany({ applicantEmail: { $in: providerEmails } });
await db.collection("users").deleteMany(testMatch);

console.log(`Removed ${testUsers.length} test users and their records.`);
await mongoose.disconnect();
