require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { promisify } = require('util');
const { OAuth2Client } = require('google-auth-library');
const User = require('./models/User');
const Transaction = require('./models/Transaction');
const Budget = require('./models/Budget');
const RecurringTransaction = require('./models/RecurringTransaction');

const app = express();
app.use(cors());
app.use(express.json());
const googleClient = new OAuth2Client();
const scrypt = promisify(crypto.scrypt);
const incomeSources = ['Salary', 'Freelance', 'Business', 'Investment', 'Other'];
const profitCategories = ['Sales', 'Services', 'Business', 'Other'];
const expenseCategories = ['Food', 'Transportation', 'Shopping', 'Education', 'Entertainment', 'Bills & rent', 'Healthcare'];

function parseIncomeProfile({ amount, category, incomeFrequency }) {
  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return { message: 'Enter a valid income amount' };
  }
  if (!incomeSources.includes(category)) {
    return { message: 'Choose a valid income source' };
  }
  if (!['Monthly', 'Annual'].includes(incomeFrequency)) {
    return { message: 'Choose a valid income frequency' };
  }
  return { amount: parsedAmount, category, incomeFrequency };
}

async function getIncomeProfile(user) {
  const legacyIncome = await Transaction.findOne({ userId: user._id, initialIncome: true });
  if (legacyIncome) {
    if (user.incomeAmount == null) {
      user.incomeAmount = legacyIncome.amount;
      user.incomeCategory = incomeSources.includes(legacyIncome.category)
        ? legacyIncome.category
        : 'Other';
      user.incomeFrequency = ['Monthly', 'Annual'].includes(legacyIncome.incomeFrequency)
        ? legacyIncome.incomeFrequency
        : 'Monthly';
      await user.save();
    }
    await Transaction.deleteOne({ _id: legacyIncome._id });
  }
  await Transaction.updateMany(
    { userId: user._id, type: 'income', category: 'Profit', initialIncome: { $ne: true } },
    { $set: { type: 'profit', category: 'Other' }, $unset: { incomeFrequency: 1 } }
  );
  return {
    amount: user.incomeAmount ?? null,
    category: user.incomeCategory || '',
    incomeFrequency: user.incomeFrequency || 'Monthly'
  };
}

function serializeUser(user, incomeProfile) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    incomeProfile
  };
}

function parseDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

function addOneMonth(date, dayOfMonth) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(dayOfMonth, lastDay)));
}

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(error => console.error('MongoDB connection error:', error.message));

const signToken = userId => jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, key] = (storedHash || '').split(':');
  if (!salt || !key || !/^[a-f\d]{32}$/i.test(salt) || !/^[a-f\d]{128}$/i.test(key)) return false;
  const derivedKey = await scrypt(password, salt, 64);
  return crypto.timingSafeEqual(derivedKey, Buffer.from(key, 'hex'));
}

function authResponse(user, incomeProfile) {
  return {
    token: signToken(user._id),
    user: serializeUser(user, incomeProfile),
    needsIncomeSetup: user.incomeSetupCompleted === false
  };
}

const auth = (req, res, next) => {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    req.userId = jwt.verify(token, process.env.JWT_SECRET).userId;
    next();
  } catch {
    res.status(401).json({ message: 'Please log in again' });
  }
};

app.post('/api/auth/register', async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { password } = req.body;
  if (!name || name.length > 80) {
    return res.status(400).json({ message: 'Enter a name of 1 to 80 characters' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ message: 'Enter a valid email address' });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(400).json({ message: 'Password must be 8 to 128 characters' });
  }

  try {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(409).json({ message: 'An account with this email already exists. Sign in instead.' });
    }

    const user = await User.create({
      name, email, password: await hashPassword(password), incomeSetupCompleted: false
    });
    const incomeProfile = await getIncomeProfile(user);
    res.status(201).json(authResponse(user, incomeProfile));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists. Sign in instead.' });
    }
    console.error('Account registration failed:', error.message);
    res.status(500).json({ message: 'Unable to create your account' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const { password } = req.body;
  if (!email || typeof password !== 'string' || !password || password.length > 128) {
    return res.status(400).json({ message: 'Enter your email and password' });
  }

  try {
    const user = await User.findOne({ email });
    if (!user || !await verifyPassword(password, user.password)) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    const incomeProfile = await getIncomeProfile(user);
    res.json(authResponse(user, incomeProfile));
  } catch (error) {
    console.error('Account sign-in failed:', error.message);
    res.status(500).json({ message: 'Unable to sign in' });
  }
});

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
    const incomeProfile = await getIncomeProfile(user);
    res.json(authResponse(user, incomeProfile));
  } catch (error) {
    console.error('Google account sign-in failed:', error.message);
    res.status(500).json({ message: 'Unable to sign in with Google' });
  }
});

app.get('/api/auth/me', auth, async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ message: 'Please log in again' });
  const incomeProfile = await getIncomeProfile(user);
  res.json({
    user: serializeUser(user, incomeProfile),
    needsIncomeSetup: user.incomeSetupCompleted === false
  });
});

app.post('/api/onboarding/income', auth, async (req, res) => {
  const profile = parseIncomeProfile(req.body);
  if (profile.message) return res.status(400).json({ message: profile.message });

  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ message: 'Please log in again' });
  if (user.incomeSetupCompleted !== false) {
    return res.status(409).json({ message: 'Income setup has already been completed' });
  }

  user.incomeAmount = profile.amount;
  user.incomeCategory = profile.category;
  user.incomeFrequency = profile.incomeFrequency;
  user.incomeSetupCompleted = true;
  await user.save();
  const incomeProfile = await getIncomeProfile(user);
  res.status(201).json({
    message: 'Income details saved',
    user: serializeUser(user, incomeProfile)
  });
});

app.put('/api/profile/income', auth, async (req, res) => {
  const profile = parseIncomeProfile(req.body);
  if (profile.message) return res.status(400).json({ message: profile.message });

  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ message: 'Please log in again' });
  user.incomeAmount = profile.amount;
  user.incomeCategory = profile.category;
  user.incomeFrequency = profile.incomeFrequency;
  user.incomeSetupCompleted = true;
  await user.save();
  const incomeProfile = await getIncomeProfile(user);
  res.json({ message: 'Income details updated', user: serializeUser(user, incomeProfile) });
});

app.get('/api/transactions', auth, requireIncomeSetupComplete, async (req, res) => {
  const transactions = await Transaction.find({ userId: req.userId }).sort({ date: -1 });
  res.json(transactions);
});

app.post('/api/transactions', auth, requireIncomeSetupComplete, async (req, res) => {
  const { type, amount, category, description = '', date } = req.body;
  const parsedAmount = Number(amount);
  const parsedDate = parseDateOnly(date);
  const validCategory = type === 'profit'
    ? profitCategories.includes(category)
    : type === 'expense' && expenseCategories.includes(category);

  if (!['profit', 'expense'].includes(type)) {
    return res.status(400).json({ message: 'Choose profit or expense' });
  }
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ message: 'Enter a valid amount' });
  }
  if (!validCategory) {
    return res.status(400).json({ message: 'Choose a valid category' });
  }
  if (typeof description !== 'string' || description.length > 160) {
    return res.status(400).json({ message: 'Description must be 160 characters or fewer' });
  }
  if (!parsedDate) return res.status(400).json({ message: 'Enter a valid transaction date' });

  try {
    const transaction = await Transaction.create({
      userId: req.userId, type, amount: parsedAmount, category, description, date: parsedDate
    });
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

app.get('/api/recurring-transactions', auth, requireIncomeSetupComplete, async (req, res) => {
  const items = await RecurringTransaction.find({ userId: req.userId, active: true })
    .sort({ nextDueDate: 1 });
  res.json(items);
});

app.post('/api/recurring-transactions', auth, requireIncomeSetupComplete, async (req, res) => {
  const { type, amount, category, description = '', nextDueDate, dueTime = '09:00', frequency = 'monthly' } = req.body;
  const parsedAmount = Number(amount);
  const parsedDate = parseDateOnly(nextDueDate);
  const validCategory = type === 'income'
    ? incomeSources.includes(category)
    : type === 'expense' && expenseCategories.includes(category);

  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ message: 'Choose income or expense' });
  }
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ message: 'Enter a valid amount' });
  }
  if (!validCategory) {
    return res.status(400).json({ message: 'Choose a valid category' });
  }
  if (typeof description !== 'string' || description.length > 160) {
    return res.status(400).json({ message: 'Description must be 160 characters or fewer' });
  }
  if (!parsedDate) {
    return res.status(400).json({ message: 'Enter a valid due date' });
  }
  if (typeof dueTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) {
    return res.status(400).json({ message: 'Enter a valid reminder time' });
  }
  if (frequency !== 'monthly') {
    return res.status(400).json({ message: 'Only monthly recurring items are supported' });
  }

  try {
    const item = await RecurringTransaction.create({
      userId: req.userId, type, amount: parsedAmount, category, description, frequency,
      nextDueDate: parsedDate, dueTime, dayOfMonth: parsedDate.getUTCDate()
    });
    res.status(201).json(item);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/api/recurring-transactions/:id/complete', auth, requireIncomeSetupComplete, async (req, res) => {
  const expectedDueDate = parseDateOnly(req.body.dueDate);
  if (!expectedDueDate) return res.status(400).json({ message: 'A valid due date is required' });

  const item = await RecurringTransaction.findOne({
    _id: req.params.id, userId: req.userId, active: true
  });
  if (!item) return res.status(404).json({ message: 'Recurring item not found' });
  if (item.nextDueDate.toISOString().slice(0, 10) !== req.body.dueDate) {
    return res.status(409).json({ message: 'This reminder has already been updated. Refresh and try again.' });
  }

  let transaction;
  try {
    transaction = await Transaction.findOneAndUpdate(
      { userId: req.userId, recurringId: item._id, recurringDueDate: expectedDueDate },
      {
        $setOnInsert: {
          userId: req.userId,
          type: item.type,
          amount: item.amount,
          category: item.category,
          description: item.description,
          date: new Date(),
          recurringId: item._id,
          recurringDueDate: expectedDueDate
        }
      },
      { upsert: true, new: true, runValidators: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    transaction = await Transaction.findOne({
      userId: req.userId, recurringId: item._id, recurringDueDate: expectedDueDate
    });
    if (!transaction) throw error;
  }

  await RecurringTransaction.findOneAndUpdate(
    { _id: item._id, userId: req.userId, nextDueDate: expectedDueDate },
    { $set: { nextDueDate: addOneMonth(expectedDueDate, item.dayOfMonth) } }
  );
  res.json({ transaction });
});

app.delete('/api/recurring-transactions/:id', auth, requireIncomeSetupComplete, async (req, res) => {
  const result = await RecurringTransaction.findOneAndDelete({
    _id: req.params.id, userId: req.userId
  });
  if (!result) return res.status(404).json({ message: 'Recurring item not found' });
  res.json({ message: 'Recurring item deleted' });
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
