const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['income', 'profit', 'expense'], required: true },
  amount: { type: Number, required: true, min: 0 },
  category: { type: String, required: true },
  description: { type: String, default: '' },
  date: { type: Date, required: true },
  incomeFrequency: { type: String, enum: ['Monthly', 'Annual', null], default: null },
  initialIncome: { type: Boolean, default: false },
  recurringId: { type: mongoose.Schema.Types.ObjectId, ref: 'RecurringTransaction' },
  recurringDueDate: { type: Date }
}, { timestamps: true });

transactionSchema.index(
  { userId: 1, initialIncome: 1 },
  { unique: true, partialFilterExpression: { initialIncome: true } }
);
transactionSchema.index(
  { recurringId: 1, recurringDueDate: 1 },
  {
    unique: true,
    partialFilterExpression: {
      recurringId: { $exists: true },
      recurringDueDate: { $exists: true }
    }
  }
);

module.exports = mongoose.model('Transaction', transactionSchema);
