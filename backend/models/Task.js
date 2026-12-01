const mongoose = require('mongoose');

const TaskSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true },
  rewardPoints: { type: Number, required: true, min: 1 },
  type: {
    type: String,
    enum: ['social', 'daily', 'onchain', 'manual'],
    default: 'social',
  },
  requiresApproval: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Task', TaskSchema);
