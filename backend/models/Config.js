const mongoose = require('mongoose');

const ConfigSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  pointsPerTap: { type: Number, default: 10 },
  energyMax: { type: Number, default: 100 },
  energyPerTap: { type: Number, default: 5 },
  energyRegenPerMinute: { type: Number, default: 10 },
  dailyTapLimit: { type: Number, default: 100 },
  dailyRewardBasePoints: { type: Number, default: 50 },
  referralRewardPoints: { type: Number, default: 20 },
  pointsToTokenRate: { type: Number, default: 0.1 },
  minAirdropPoints: { type: Number, default: 1000 },
});

module.exports = mongoose.model('Config', ConfigSchema);
