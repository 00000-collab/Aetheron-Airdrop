const mongoose = require('mongoose');

const UsedNonceSchema = new mongoose.Schema(
  {
    nonce: { type: String, required: true },
    usedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const DailyRewardHistorySchema = new mongoose.Schema(
  {
    day: { type: Number, required: true },
    points: { type: Number, required: true },
    claimedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const UserSchema = new mongoose.Schema({
  address: { type: String, required: true, unique: true, lowercase: true },
  points: { type: Number, default: 0 },
  energy: { type: Number, default: 100 },
  lastEnergyUpdate: { type: Date, default: Date.now },
  dailyRewardDate: { type: String, default: null }, // YYYY-MM-DD
  dailyRewardStreak: { type: Number, default: 0 }, // 1..7 cycle
  dailyRewardHistory: { type: [DailyRewardHistorySchema], default: [] },
  referralCode: { type: String, unique: true },
  referredBy: { type: String, default: null, lowercase: true },
  referralRewarded: { type: Boolean, default: false },
  tapDate: { type: String, default: null }, // YYYY-MM-DD
  tapCount: { type: Number, default: 0 },
  usedNonces: { type: [UsedNonceSchema], default: [] },
});

module.exports = mongoose.model('User', UserSchema);
