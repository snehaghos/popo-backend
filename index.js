const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const authRoutes = require("./router/auth");

require("dotenv").config();
connectDB();

const app = express();
app.use(cors({
  origin: 'http://localhost:3000', 
  credentials: true,
}));
app.use(express.json());

app.use("/api/auth", authRoutes);

module.exports = app;
