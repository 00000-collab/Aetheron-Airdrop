const mongoose = require('mongoose');

const TaskCompletionSchema = new mongoose.Schema({
  userAddress: { type: String, required: true, lowercase: true },
  taskId: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
  },
  proof: { type: String, default: '' },
  rewarded: { type: Boolean, default: false },
  completedAt: { type: Date, default: Date.now },
});

TaskCompletionSchema.index({ userAddress: 1, taskId: 1 }, { unique: true });

module.exports = mongoose.model('TaskCompletion', TaskCompletionSchema);
