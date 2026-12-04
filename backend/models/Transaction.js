const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['income', 'expense'], required: true },
  amount: { type: Number, required: true, min: 0 },
  category: { type: String, required: true },
  description: { type: String, default: '' },
  date: { type: Date, required: true },
  incomeFrequency: { type: String, enum: ['Monthly', 'Annual', null], default: null },
  initialIncome: { type: Boolean, default: false }
}, { timestamps: true });

transactionSchema.index(
  { userId: 1, initialIncome: 1 },
  { unique: true, partialFilterExpression: { initialIncome: true } }
);

module.exports = mongoose.model('Transaction', transactionSchema);
