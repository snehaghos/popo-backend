const express = require("express");
const router = express.Router();
const { register, login } = require("../controllers/authcontroller");
const User = require("../models/User");

// Public Routes
router.post("/register", register);
router.post("/login", login);

router.post("/refresh-token", async (req, res) => {
  const token = req.cookies.refreshToken;
  if (!token) return res.status(401).json({ message: "No refresh token" });

  try {
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const user = await User.findById(decoded._id);
    if (!user || user.refreshToken !== token)
      return res.status(403).json({ message: "Invalid refresh token" });

    const newAccessToken = generateAccessToken(user);
    return res.json({ accessToken: newAccessToken });
  } catch (err) {
    return res.status(403).json({ message: "Invalid or expired token" });
  }
});

router.post("/logout", async (req, res) => {
  res.clearCookie("refreshToken");
  // Optional: remove refresh token from DB
  const user = await User.findOne({ refreshToken: req.cookies.refreshToken });
  if (user) {
    user.refreshToken = null;
    await user.save();
  }
  res.json({ message: "Logged out" });
});


module.exports = router;
