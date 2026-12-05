const mongoose = require('mongoose');

const recurringTransactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['income', 'expense'], required: true },
  amount: { type: Number, required: true, min: 0 },
  category: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true, maxlength: 160 },
  frequency: { type: String, enum: ['monthly'], default: 'monthly', required: true },
  nextDueDate: { type: Date, required: true },
  dueTime: { type: String, default: '09:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  dayOfMonth: { type: Number, required: true, min: 1, max: 31 },
  active: { type: Boolean, default: true }
}, { timestamps: true });

recurringTransactionSchema.index({ userId: 1, active: 1, nextDueDate: 1 });

module.exports = mongoose.model('RecurringTransaction', recurringTransactionSchema);
