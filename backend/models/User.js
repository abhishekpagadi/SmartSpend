const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  googleId: { type: String, unique: true, sparse: true },
  password: { type: String },
  incomeSetupCompleted: { type: Boolean, default: true },
  incomeAmount: { type: Number, min: 0.01 },
  incomeCategory: { type: String, enum: ['Salary', 'Freelance', 'Business', 'Investment', 'Other'] },
  incomeFrequency: { type: String, enum: ['Monthly', 'Annual'] }
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
