require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const User = require('./models/User');
const Transaction = require('./models/Transaction');
const Budget = require('./models/Budget');

const app = express();
app.use(cors());
app.use(express.json());
const googleClient = new OAuth2Client();
const incomeSources = ['Salary', 'Freelance', 'Business', 'Investment', 'Other'];

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(error => console.error('MongoDB connection error:', error.message));

const signToken = userId => jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
const auth = (req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    req.userId = jwt.verify(token, process.env.JWT_SECRET).userId;
    next();
  } catch {
    res.status(401).json({ message: 'Please log in again' });
  }
};

async function requireIncomeSetupComplete(req, res, next) {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ message: 'Please log in again' });
    if (user.incomeSetupCompleted === false) {
      return res.status(403).json({ message: 'Complete your income setup to continue' });
    }
    next();
  } catch (error) {
    next(error);
  }
}

app.post('/api/auth/google', async (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID) {
    return res.status(503).json({ message: 'Google sign-in is not configured on the server' });
  }
  const { credential } = req.body;
  if (typeof credential !== 'string' || !credential) {
    return res.status(400).json({ message: 'Google credential is required' });
  }

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    payload = ticket.getPayload();
  } catch (error) {
    console.error('Google credential verification failed:', error.message);
    return res.status(401).json({ message: 'Google sign-in could not be verified' });
  }

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    return res.status(401).json({ message: 'Use a Google account with a verified email address' });
  }

  try {
    let user = await User.findOne({ googleId: payload.sub });
    if (!user) {
      user = await User.findOne({ email: payload.email.toLowerCase() });
      if (user) {
        user.googleId = payload.sub;
        user.name = payload.name || user.name;
        user.password = undefined;
        await user.save();
      } else {
        user = await User.create({
          googleId: payload.sub,
          name: payload.name || payload.email.split('@')[0],
          email: payload.email,
          incomeSetupCompleted: false
        });
      }
    }
    res.json({
      token: signToken(user._id),
      user: { id: user._id, name: user.name, email: user.email },
      needsIncomeSetup: user.incomeSetupCompleted === false
    });
  } catch (error) {
    console.error('Google account sign-in failed:', error.message);
    res.status(500).json({ message: 'Unable to sign in with Google' });
  }
});

app.get('/api/auth/me', auth, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ message: 'Please log in again' });
  res.json({
    user: { id: user._id, name: user.name, email: user.email },
    needsIncomeSetup: user.incomeSetupCompleted === false
  });
});

app.post('/api/onboarding/income', auth, async (req, res) => {
  const { amount, category, date, incomeFrequency } = req.body;
  const parsedAmount = Number(amount);
  const parsedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00.000Z`)
    : null;

  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ message: 'Enter a valid income amount' });
  }
  if (!incomeSources.includes(category)) {
    return res.status(400).json({ message: 'Choose a valid income source' });
  }
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    return res.status(400).json({ message: 'Enter a valid income date' });
  }
  if (!['Monthly', 'Annual'].includes(incomeFrequency)) {
    return res.status(400).json({ message: 'Choose a valid income frequency' });
  }

  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ message: 'Please log in again' });
  if (user.incomeSetupCompleted !== false) {
    return res.status(409).json({ message: 'Income setup has already been completed' });
  }

  await Transaction.findOneAndUpdate(
    { userId: req.userId, initialIncome: true },
    {
      $set: {
        type: 'income',
        amount: parsedAmount,
        category,
        description: 'Initial income',
        date: parsedDate,
        incomeFrequency,
        initialIncome: true
      }
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  user.incomeSetupCompleted = true;
  await user.save();
  res.status(201).json({ message: 'Income details saved' });
});

app.get('/api/transactions', auth, requireIncomeSetupComplete, async (req, res) => {
  const transactions = await Transaction.find({ userId: req.userId }).sort({ date: -1 });
  res.json(transactions);
});

app.post('/api/transactions', auth, requireIncomeSetupComplete, async (req, res) => {
  try {
    const transaction = await Transaction.create({ ...req.body, userId: req.userId });
    res.status(201).json(transaction);
  } catch (error) { res.status(400).json({ message: error.message }); }
});

app.put('/api/transactions/:id', auth, requireIncomeSetupComplete, async (req, res) => {
  const transaction = await Transaction.findOneAndUpdate(
    { _id: req.params.id, userId: req.userId }, req.body, { new: true, runValidators: true }
  );
  if (!transaction) return res.status(404).json({ message: 'Transaction not found' });
  res.json(transaction);
});

app.delete('/api/transactions/:id', auth, requireIncomeSetupComplete, async (req, res) => {
  const result = await Transaction.findOneAndDelete({ _id: req.params.id, userId: req.userId });
  if (!result) return res.status(404).json({ message: 'Transaction not found' });
  res.json({ message: 'Transaction deleted' });
});

app.get('/api/budgets', auth, requireIncomeSetupComplete, async (req, res) => {
  res.json(await Budget.find({ userId: req.userId }).sort({ year: -1, month: -1 }));
});

app.post('/api/budgets', auth, requireIncomeSetupComplete, async (req, res) => {
  try {
    const budget = await Budget.findOneAndUpdate(
      { userId: req.userId, category: req.body.category, month: req.body.month, year: req.body.year },
      { ...req.body, userId: req.userId }, { upsert: true, new: true, runValidators: true }
    );
    res.status(201).json(budget);
  } catch (error) { res.status(400).json({ message: error.message }); }
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
