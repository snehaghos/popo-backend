import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRoutes from "./routes/authRoutes";
import petRoutes from "./routes/petRoutes";
import activityRoutes from "./routes/activityRoutes";
import productRoutes from "./routes/productRoutes";
import orderRoutes from "./routes/orderRoutes";
import communityRoutes from "./routes/communityRoutes";
import connectRoutes from "./routes/connectRoutes";
import pharmacyRoutes from "./routes/pharmacyRoutes";
import jobRoutes from "./routes/jobRoutes";
import ambulanceRoutes from "./routes/ambulanceRoutes";
import adminRoutes from "./routes/adminRoutes";
import chatRoutes from "./routes/chatRoutes";
import providerRoutes from "./routes/providerRoutes";
import emergencyRoutes from "./routes/emergencyRoutes";
import subscriptionRoutes from "./routes/subscriptionRoutes";
import reminderRoutes from "./routes/reminderRoutes";
import donationRoutes from "./routes/donationRoutes";

const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:5173,http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "popo-backend" });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/pets", petRoutes);
  app.use("/api/activities", activityRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/community", communityRoutes);
  app.use("/api/connect", connectRoutes);
  app.use("/api/pharmacy", pharmacyRoutes);
  app.use("/api", jobRoutes);
  app.use("/api/providers", providerRoutes);
  app.use("/api/emergency-contacts", emergencyRoutes);
  app.use("/api/subscription", subscriptionRoutes);
  app.use("/api/reminders", reminderRoutes);
  app.use("/api/donations", donationRoutes);
  app.use("/api/ambulance", ambulanceRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/chat", chatRoutes);

  app.use((_req, res) => {
    res.status(404).json({ message: "Route not found" });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Server error:", err);
    if (res.headersSent) return;
    res.status(500).json({ message: err.message || "Server error" });
  });

  return app;
}
