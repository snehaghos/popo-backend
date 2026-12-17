import mongoose from "mongoose";

/** Try to connect to MongoDB. Returns true on success, false otherwise. */
export async function connectDB(uri?: string): Promise<boolean> {
  if (!uri) return false;
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500 });
    console.log("MongoDB connected");
    return true;
  } catch (err) {
    console.warn(
      "MongoDB not reachable, using local JSON storage (data/db.json):",
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}
