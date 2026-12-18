import bcrypt from "bcryptjs";
import { connectDB } from "../config/db";
import type { Store } from "../types";
import { JsonStore } from "./JsonStore";
import { MongoStore } from "./MongoStore";
import {
  defaultPets,
  medicalRecords,
  seedActivities,
  seedJobs,
  seedOwners,
  seedPharmacies,
  seedPosts,
  seedProducts,
  vaccinations,
} from "../data/seed";

let activeStore: Store = new JsonStore();

export function store(): Store {
  return activeStore;
}

async function seedIfEmpty(collection: string, items: Record<string, any>[]) {
  const existing = await activeStore.list(collection);
  if (existing.length > 0) return;
  for (const item of items) await activeStore.create(collection, item);
}

/** Pick MongoDB when available, otherwise use the JSON file store. Then seed base data. */
export async function initStore(mongoUri?: string): Promise<Store> {
  const connected = await connectDB(mongoUri);
  activeStore = connected ? new MongoStore() : new JsonStore();
  console.log(connected ? "Storage: MongoDB" : "Storage: local JSON file (data/db.json)");

  await seedIfEmpty("products", seedProducts);
  // Insert in reverse so the newest-first sort returns the seed order.
  await seedIfEmpty("activities", [...seedActivities].reverse().map((a) => ({ ...a, ownerId: "demo" })));
  await seedIfEmpty("posts", [...seedPosts].reverse().map((p) => ({ ...p, authorId: "demo" })));
  await seedIfEmpty("owners", seedOwners);
  await seedIfEmpty("pharmacies", seedPharmacies);
  await seedIfEmpty("jobs", seedJobs);
  // Make sure existing job boards get at least one internship role after an upgrade.
  const existingJobs = await activeStore.list("jobs");
  if (!existingJobs.some((job) => String(job.type ?? "").toLowerCase() === "internship")) {
    const internships = seedJobs.filter((job) => job.type === "Internship");
    for (const job of internships) await activeStore.create("jobs", job);
  }

  // Starter pets for guests (shared demo scope).
  const demoPets = await activeStore.list("pets");
  if (!demoPets.some((pet) => pet.ownerId === "demo")) {
    for (const pet of [...defaultPets].reverse()) {
      await activeStore.create("pets", { ...pet, ownerId: "demo", owner: "You", medicalRecords, vaccinations });
    }
  }

  // Demo accounts so the app can be tried right away.
  const users = await activeStore.list("users");
  if (users.length === 0) {
    const demoHash = await bcrypt.hash("demo1234", 10);
    const adminHash = await bcrypt.hash("admin1234", 10);
    const demoUser = await activeStore.create("users", {
      name: "Demo Pet Parent",
      email: "demo@popo.com",
      password: demoHash,
      role: "pet_owner",
    });
    await activeStore.create("users", { name: "POPO Admin", email: "admin@popo.com", password: adminHash, role: "admin" });
    for (const pet of defaultPets) {
      await activeStore.create("pets", {
        ...pet,
        ownerId: demoUser._id,
        owner: "You",
        medicalRecords,
        vaccinations,
      });
    }
  }

  return activeStore;
}
