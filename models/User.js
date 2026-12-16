const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true },
  password: String,
  role: {
    type: String,
    enum: ['pet_owner', 'admin', 'job_seeker', 'ambulance_provider'],
    default: 'pet_owner',
  },
  refreshToken: {
  type: String,
  default: null,
},

});

module.exports = mongoose.model("User", userSchema);
