const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const generateAccessToken = (user) => {
  return jwt.sign({ _id: user._id, role: user.role }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: process.env.ACCESS_TOKEN_EXPIRY,
  });
};

const generateRefreshToken = (user) => {
  return jwt.sign({ _id: user._id }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.REFRESH_TOKEN_EXPIRY,
  });
};


exports.register = async (req, res) => {
  const { name, email, password, role } = req.body;

  // Role validation
  const allowedRoles = ['pet_owner', 'admin', 'ambulance_provider', 'job_seeker'];
  if (role && !allowedRoles.includes(role)) {
    return res.status(400).json({ message: "Invalid role specified" });
  }

  try {
    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: "Email already in use" });

    const hashed = await bcrypt.hash(password, 10);
    const user = new User({ name, email, password: hashed, role });

    await user.save();

    // Exclude password from response
    const userResponse = {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    res.status(201).json({ message: "Registered successfully", user: userResponse });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};




exports.login = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) return res.status(400).json({ message: "User not found" });

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) return res.status(400).json({ message: "Invalid credentials" });

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);

  // Optional: Store refresh token in DB (for logout later)
  user.refreshToken = refreshToken;
  await user.save();

  // Send refresh token via HTTP-only cookie (recommended)
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });

  return res.json({
    refreshToken,
    accessToken,
    user: {
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
};
