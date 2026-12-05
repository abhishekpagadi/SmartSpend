import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ResponsiveContainer, Tooltip, XAxis,
  BarChart, Bar, CartesianGrid, Pie as RechartsPie,
  PieChart as RechartsPieChart, Cell, Legend
} from 'recharts'
import {
  LayoutDashboard, ArrowLeftRight, WalletCards, PieChart,
  Bell, Settings, Search, Plus, TrendingUp, TrendingDown,
  Download, ChevronDown, LogOut, X, CalendarClock, Check, Trash2
} from 'lucide-react'
import './App.css'

const API = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api'))
  .replace(/\/+$/, '')
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID
const categories = ['Food', 'Transportation', 'Shopping', 'Education', 'Entertainment', 'Bills & rent', 'Healthcare']
const incomeSources = ['Salary', 'Freelance', 'Business', 'Investment', 'Other']
const profitCategories = ['Sales', 'Services', 'Business', 'Other']
const colors = ['#ff8a65', '#7c8cf7', '#f4bd50', '#43b7a6', '#a78bfa', '#ef798a', '#64a6bd']

function App() {
  const [token, setToken] = useState(localStorage.getItem('expense_token'))
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('expense_user') || 'null'))
  const [authReady, setAuthReady] = useState(!localStorage.getItem('expense_token'))
  const [needsIncomeSetup, setNeedsIncomeSetup] = useState(false)
  const [incomeSetup, setIncomeSetup] = useState({
    amount: '', category: 'Salary', incomeFrequency: 'Monthly'
  })
  const [incomeSetupError, setIncomeSetupError] = useState('')
  const [savingIncomeSetup, setSavingIncomeSetup] = useState(false)
  const [incomeSettingsError, setIncomeSettingsError] = useState('')
  const [savingIncomeSettings, setSavingIncomeSettings] = useState(false)
  const [transactions, setTransactions] = useState([])
  const [budgets, setBudgets] = useState([])
  const [recurringItems, setRecurringItems] = useState([])
  const [deadlineReminders, setDeadlineReminders] = useState([])
  const [authError, setAuthError] = useState('')
  const [authMode, setAuthMode] = useState('login')
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' })
  const [submittingAuth, setSubmittingAuth] = useState(false)
  const googleButtonRef = useRef(null)
  const [showModal, setShowModal] = useState(false)
  const [showRecurringModal, setShowRecurringModal] = useState(false)
  const [savingRecurring, setSavingRecurring] = useState(false)
  const [completingRecurringId, setCompletingRecurringId] = useState('')
  const [activeView, setActiveView] = useState('Dashboard')
  const [showSearch, setShowSearch] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [search, setSearch] = useState('')
  const [budgetLimit, setBudgetLimit] = useState('0')
  const [toast, setToast] = useState('')
  const [trendPeriod, setTrendPeriod] = useState('month')
  const [form, setForm] = useState({
    type: 'expense', amount: '', category: 'Food', description: '',
    date: new Date().toISOString().slice(0, 10)
  })
  const [recurringForm, setRecurringForm] = useState({
    type: 'expense', amount: '', category: 'Bills & rent', description: '',
    nextDueDate: new Date().toISOString().slice(0, 10), dueTime: '09:00'
  })

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
  const loadData = async () => {
    if (!token || needsIncomeSetup) return
    try {
      const [txnRes, budgetRes, recurringRes] = await Promise.all([
        fetch(`${API}/transactions`, { headers }),
        fetch(`${API}/budgets`, { headers }),
        fetch(`${API}/recurring-transactions`, { headers })
      ])
      if ([txnRes, budgetRes, recurringRes].some(response => response.status === 401)) return logout()
      if (!txnRes.ok || !budgetRes.ok || !recurringRes.ok) {
        throw new Error('Could not load your financial data')
      }
      const [loadedTransactions, loadedBudgets, loadedRecurringItems] = await Promise.all([
        txnRes.json(), budgetRes.json(), recurringRes.json()
      ])
      setTransactions(loadedTransactions)
      setBudgets(loadedBudgets)
      setRecurringItems(loadedRecurringItems)
      const overall = loadedBudgets.find(b => b.category === 'Overall')
      if (overall) setBudgetLimit(String(overall.monthlyLimit))
    } catch (error) { setAuthError(error.message || 'Cannot reach the server') }
  }

  useEffect(() => {
    if (!token) {
      setAuthReady(true)
      return
    }

    let cancelled = false
    setAuthReady(false)
    fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.message || 'Could not verify your account')
        if (cancelled) return
        setUser(data.user)
        setIncomeSetup({
          amount: data.user.incomeProfile?.amount == null ? '' : String(data.user.incomeProfile.amount),
          category: data.user.incomeProfile?.category || 'Salary',
          incomeFrequency: data.user.incomeProfile?.incomeFrequency || 'Monthly'
        })
        localStorage.setItem('expense_user', JSON.stringify(data.user))
        setNeedsIncomeSetup(data.needsIncomeSetup)
      })
      .catch(error => {
        if (!cancelled) {
          setAuthError(error.message || 'Could not verify your account')
          logout()
        }
      })
      .finally(() => {
        if (!cancelled) setAuthReady(true)
      })

    return () => { cancelled = true }
  }, [token])

  useEffect(() => {
    if (token && authReady && !needsIncomeSetup) loadData()
  }, [token, authReady, needsIncomeSetup])

  useEffect(() => {
    if (!token || !recurringItems.length) return

    const checkUpcomingDeadlines = () => {
      const now = Date.now()
      const approaching = recurringItems.filter(item => {
        const dueDate = item.nextDueDate.slice(0, 10)
        const dueTime = item.dueTime || '09:00'
        const remaining = new Date(`${dueDate}T${dueTime}:00`).getTime() - now
        const alertKey = `expense_reminder_alert:${item._id}:${dueDate}:${dueTime}`
        if (remaining < 0 || remaining > 24 * 60 * 60 * 1000 || localStorage.getItem(alertKey)) return false
        localStorage.setItem(alertKey, 'shown')
        return true
      })

      if (approaching.length) setDeadlineReminders(approaching)
    }

    checkUpcomingDeadlines()
    const intervalId = window.setInterval(checkUpcomingDeadlines, 60 * 1000)
    return () => window.clearInterval(intervalId)
  }, [token, recurringItems])

  useEffect(() => {
    if (token) return
    if (!GOOGLE_CLIENT_ID) return

    let script = document.getElementById('google-identity-services')
    const handleLoadError = () => setAuthError('Could not load Google sign-in. Check your internet connection.')
    const initializeGoogle = () => {
      if (!window.google?.accounts?.id || !googleButtonRef.current) return
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async ({ credential }) => {
          setAuthError('')
          try {
            const response = await fetch(`${API}/auth/google`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential })
            })
            const data = await response.json()
            if (!response.ok) {
              setAuthError(data.message || 'Google sign-in failed')
              return
            }
            localStorage.setItem('expense_token', data.token)
            localStorage.setItem('expense_user', JSON.stringify(data.user))
            setToken(data.token)
            setUser(data.user)
            setNeedsIncomeSetup(data.needsIncomeSetup)
            setAuthReady(false)
          } catch {
            setAuthError('Could not connect to the server. Please try again.')
          }
        }
      })
      googleButtonRef.current.replaceChildren()
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 320
      })
    }

    if (window.google?.accounts?.id) {
      initializeGoogle()
    } else {
      if (!script) {
        script = document.createElement('script')
        script.id = 'google-identity-services'
        script.src = 'https://accounts.google.com/gsi/client'
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
      script.addEventListener('load', initializeGoogle)
      script.addEventListener('error', handleLoadError)
    }

    return () => {
      script?.removeEventListener('load', initializeGoogle)
      script?.removeEventListener('error', handleLoadError)
    }
  }, [token])

  const regularIncome = Number(user?.incomeProfile?.amount || 0)
  const totals = useMemo(() => {
    const profit = transactions.filter(t => t.type === 'profit').reduce((s, t) => s + t.amount, 0)
    const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    const balance = regularIncome + profit - expense
    return { profit, expense, balance, savings: balance }
  }, [transactions, regularIncome])

  const categoryData = useMemo(() => categories.map((category, index) => ({
    name: category,
    value: transactions.filter(t => t.type === 'expense' && t.category === category).reduce((s, t) => s + t.amount, 0),
    fill: colors[index]
  })).filter(item => item.value > 0), [transactions])

  const trendData = useMemo(() => {
    const now = new Date()
    const grouped = {}
    transactions.forEach(t => {
      if (!['profit', 'expense'].includes(t.type)) return
      const date = new Date(t.date)
      const key = date.toISOString().slice(0, 10)
      grouped[key] ||= { profit: 0, expense: 0 }
      grouped[key][t.type] += t.amount
    })

    if (trendPeriod === 'year') {
      return Array.from({ length: 12 }, (_, index) => {
        const monthStart = new Date(now.getFullYear(), index, 1)
        const keyPrefix = `${now.getFullYear()}-${String(index + 1).padStart(2, '0')}`
        const totals = Object.entries(grouped).reduce((sum, [key, value]) => {
          if (key.startsWith(keyPrefix)) {
            sum.profit += value.profit
            sum.expense += value.expense
          }
          return sum
        }, { profit: 0, expense: 0 })
        return { label: monthStart.toLocaleString('en', { month: 'short' }), ...totals }
      })
    }

    const range = trendPeriod === 'day' ? 7 : now.getDate()
    return Array.from({ length: range }, (_, index) => {
      const date = trendPeriod === 'day'
        ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - (range - index - 1))
        : new Date(now.getFullYear(), now.getMonth(), index + 1)
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      return {
        label: trendPeriod === 'day'
          ? `${date.toLocaleString('en', { weekday: 'short' })} ${date.getDate()}`
          : String(date.getDate()),
        ...grouped[key]
      }
    }).map(point => ({ profit: 0, expense: 0, ...point }))
  }, [transactions, trendPeriod])
  const chartTotals = trendData.reduce((sum, point) => ({
    profit: sum.profit + point.profit,
    expense: sum.expense + point.expense
  }), { profit: 0, expense: 0 })

  function logout() {
    localStorage.removeItem('expense_token')
    localStorage.removeItem('expense_user')
    setToken(null)
    setUser(null)
    setNeedsIncomeSetup(false)
    setAuthReady(true)
  }

  async function submitAuth(e) {
    e.preventDefault()
    setSubmittingAuth(true)
    setAuthError('')
    try {
      const response = await fetch(`${API}/auth/${authMode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm)
      })
      const data = await response.json()
      if (!response.ok) {
        setAuthError(data.message || 'Could not sign in')
        return
      }
      localStorage.setItem('expense_token', data.token)
      localStorage.setItem('expense_user', JSON.stringify(data.user))
      setToken(data.token)
      setUser(data.user)
      setNeedsIncomeSetup(data.needsIncomeSetup)
      setAuthReady(false)
    } catch {
      setAuthError('Could not connect to the server. Please try again.')
    } finally {
      setSubmittingAuth(false)
    }
  }

  async function submitIncomeSetup(e) {
    e.preventDefault()
    setSavingIncomeSetup(true)
    setIncomeSetupError('')
    try {
      const response = await fetch(`${API}/onboarding/income`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...incomeSetup, amount: Number(incomeSetup.amount) })
      })
      const data = await response.json()
      if (!response.ok) {
        setIncomeSetupError(data.message || 'Could not save your income details')
        return
      }
      setUser(data.user)
      localStorage.setItem('expense_user', JSON.stringify(data.user))
      setNeedsIncomeSetup(false)
    } catch {
      setIncomeSetupError('Could not connect to the server. Please try again.')
    } finally {
      setSavingIncomeSetup(false)
    }
  }

  async function submitIncomeSettings(e) {
    e.preventDefault()
    setSavingIncomeSettings(true)
    setIncomeSettingsError('')
    try {
      const response = await fetch(`${API}/profile/income`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ ...incomeSetup, amount: Number(incomeSetup.amount) })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not update your income')
      setUser(data.user)
      localStorage.setItem('expense_user', JSON.stringify(data.user))
      notify('Income profile updated')
    } catch (error) {
      setIncomeSettingsError(error.message || 'Could not connect to the server')
    } finally {
      setSavingIncomeSettings(false)
    }
  }

  async function submitTransaction(e) {
    e.preventDefault()
    try {
      const response = await fetch(`${API}/transactions`, {
        method: 'POST', headers, body: JSON.stringify({
          ...form,
          amount: Number(form.amount)
        })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not save transaction')
      setShowModal(false)
      setForm({ type: 'expense', amount: '', category: 'Food', description: '', date: new Date().toISOString().slice(0, 10) })
      await loadData()
      notify(`${form.type === 'profit' ? 'Profit' : 'Expense'} saved`)
    } catch (error) {
      notify(error.message || 'Could not connect to the server')
    }
  }

  function notify(message) {
    setToast(message)
    window.setTimeout(() => setToast(''), 3000)
  }

  async function submitRecurring(e) {
    e.preventDefault()
    setSavingRecurring(true)
    try {
      const response = await fetch(`${API}/recurring-transactions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...recurringForm, amount: Number(recurringForm.amount), frequency: 'monthly' })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not save recurring item')
      setShowRecurringModal(false)
      setRecurringForm({
        type: 'expense', amount: '', category: 'Bills & rent', description: '',
        nextDueDate: new Date().toISOString().slice(0, 10), dueTime: '09:00'
      })
      await loadData()
      notify('Recurring reminder saved')
    } catch (error) {
      notify(error.message || 'Could not connect to the server')
    } finally {
      setSavingRecurring(false)
    }
  }

  async function completeRecurring(item) {
    setCompletingRecurringId(item._id)
    try {
      const response = await fetch(`${API}/recurring-transactions/${item._id}/complete`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ dueDate: item.nextDueDate.slice(0, 10) })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not record this payment')
      setDeadlineReminders(reminders => reminders.filter(reminder => reminder._id !== item._id))
      await loadData()
      notify(item.type === 'income' ? 'Income recorded' : 'Payment recorded')
    } catch (error) {
      notify(error.message || 'Could not connect to the server')
    } finally {
      setCompletingRecurringId('')
    }
  }

  async function deleteRecurring(id) {
    if (!window.confirm('Delete this recurring reminder?')) return
    try {
      const response = await fetch(`${API}/recurring-transactions/${id}`, { method: 'DELETE', headers })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Could not delete reminder')
      setDeadlineReminders(reminders => reminders.filter(reminder => reminder._id !== id))
      await loadData()
      notify('Recurring reminder deleted')
    } catch (error) {
      notify(error.message || 'Could not connect to the server')
    }
  }

  async function saveBudget(e) {
    e.preventDefault()
    const now = new Date()
    const res = await fetch(`${API}/budgets`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        category: 'Overall',
        monthlyLimit: Number(budgetLimit),
        month: now.getMonth() + 1,
        year: now.getFullYear()
      })
    })
    if (res.ok) {
      await loadData()
      notify('Budget saved successfully')
    } else {
      notify('Could not save budget')
    }
  }

  async function deleteTransaction(id) {
    await fetch(`${API}/transactions/${id}`, { method: 'DELETE', headers })
    loadData()
  }

  function exportCSV() {
    const rows = [['Date', 'Type', 'Category', 'Description', 'Amount'], ...transactions.map(t =>
      [t.date.slice(0, 10), t.type, t.category, t.description, t.amount]
    )]
    const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    link.download = 'expense-report.csv'
    link.click()
  }

  if (!authReady) return (
    <div className="auth-page">
      <div className="auth-brand"><div className="logo-mark">S</div><span>SmartSpend</span></div>
      <div className="auth-card"><h1>Loading your account</h1><p>Please wait while we securely load your profile.</p></div>
    </div>
  )

  if (!token) return (
    <div className="auth-page">
      <div className="auth-brand"><div className="logo-mark">S</div><span>SmartSpend</span></div>
      <div className="auth-card">
        <h1>{authMode === 'register' ? 'Create your account' : 'Welcome to SmartSpend'}</h1>
        <p>{authMode === 'register' ? 'Create an account to start managing your money.' : 'Sign in with your email and password or Google.'}</p>
        {authError && <div className="auth-error" role="alert">{authError}</div>}
        <form className="auth-form" onSubmit={submitAuth}>
          {authMode === 'register' && <label>
            Name
            <input
              type="text"
              autoComplete="name"
              maxLength={80}
              value={authForm.name}
              onChange={e => setAuthForm({ ...authForm, name: e.target.value })}
              required
            />
          </label>}
          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              value={authForm.email}
              onChange={e => setAuthForm({ ...authForm, email: e.target.value })}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
              minLength={authMode === 'register' ? 8 : undefined}
              maxLength={128}
              value={authForm.password}
              onChange={e => setAuthForm({ ...authForm, password: e.target.value })}
              required
            />
          </label>
          <button className="primary-btn" type="submit" disabled={submittingAuth}>
            {submittingAuth ? 'Please wait...' : authMode === 'register' ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <div className="auth-divider"><span>or</span></div>
        {GOOGLE_CLIENT_ID
          ? <div className="google-signin-button" ref={googleButtonRef} />
          : <button className="google-signin-placeholder" type="button" disabled><strong>G</strong>Continue with Google</button>}
        <p className="auth-footnote">
          {authMode === 'register' ? 'Already have an account?' : 'New to SmartSpend?'}{' '}
          <button className="text-btn" type="button" onClick={() => {
            setAuthMode(authMode === 'register' ? 'login' : 'register')
            setAuthError('')
          }}>
            {authMode === 'register' ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </div>
    </div>
  )

  if (needsIncomeSetup) return (
    <div className="auth-page">
      <div className="auth-brand"><div className="logo-mark">S</div><span>SmartSpend</span></div>
      <div className="auth-card onboarding-card">
        <h1>Set up your income</h1>
        <p>Add your regular income profile. It contributes to the balance but stays separate from Profit and Expense transactions.</p>
        {incomeSetupError && <div className="auth-error" role="alert">{incomeSetupError}</div>}
        <form className="onboarding-form" onSubmit={submitIncomeSetup}>
          <label>Income source
            <select value={incomeSetup.category} onChange={e => setIncomeSetup({ ...incomeSetup, category: e.target.value })}>
              {incomeSources.map(source => <option key={source}>{source}</option>)}
            </select>
          </label>
          <label>Income amount
            <input type="number" min="0.01" step="0.01" placeholder="₹ 0" value={incomeSetup.amount} onChange={e => setIncomeSetup({ ...incomeSetup, amount: e.target.value })} required />
          </label>
          <label>Income frequency
            <select value={incomeSetup.incomeFrequency} onChange={e => setIncomeSetup({ ...incomeSetup, incomeFrequency: e.target.value })}>
              <option>Monthly</option><option>Annual</option>
            </select>
          </label>
          <button className="primary-btn" type="submit" disabled={savingIncomeSetup}>
            {savingIncomeSetup ? 'Saving...' : 'Save and continue'}
          </button>
        </form>
      </div>
    </div>
  )

  const monthlyBudget = budgets.find(b => b.category === 'Overall')?.monthlyLimit ?? 0
  const budgetUsage = monthlyBudget > 0
    ? Math.min(totals.expense / monthlyBudget * 100, 100)
    : 0
  const filteredTransactions = transactions.filter(t =>
    `${t.description} ${t.category} ${t.type} ${t.amount}`.toLowerCase().includes(search.toLowerCase())
  )
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

  return (
    <div className="app-shell">
      <aside>
        <div className="brand"><div className="logo-mark">S</div><span>SmartSpend</span></div>
        <nav>
          <button title="Dashboard" className={activeView === 'Dashboard' ? 'active' : ''} onClick={() => setActiveView('Dashboard')}><LayoutDashboard size={19} />Dashboard</button>
          <button title="Transactions" className={activeView === 'Transactions' ? 'active' : ''} onClick={() => setActiveView('Transactions')}><ArrowLeftRight size={19} />Transactions</button>
          <button title="Budgets" className={activeView === 'Budgets' ? 'active' : ''} onClick={() => setActiveView('Budgets')}><WalletCards size={19} />Budgets</button>
          <button title="Reports" className={activeView === 'Reports' ? 'active' : ''} onClick={() => setActiveView('Reports')}><PieChart size={19} />Reports</button>
        </nav>
        <div className="side-bottom">
          <button title="Notifications" onClick={() => setShowNotifications(true)}><Bell size={19} />Notifications</button>
          <button title="Settings" className={activeView === 'Settings' ? 'active' : ''} onClick={() => setActiveView('Settings')}><Settings size={19} />Settings</button>
          <button title="Log out" onClick={logout}><LogOut size={19} />Log out</button>
        </div>
      </aside>

      <main>
        <header className={activeView === 'Dashboard' ? 'dashboard-header' : ''}>
          <div className="header-toolbar">
            <button className="search-trigger" onClick={() => setShowSearch(true)}><Search size={16}/><span>Search transactions...</span><kbd>/</kbd></button>
            <div className="header-actions">
              <button className="notification-trigger" onClick={() => setShowNotifications(true)}><Bell size={17}/><span>Notifications</span><i /></button>
              <button className="avatar" title={user?.name || 'Account'}>{user?.name?.[0] || 'U'}<ChevronDown size={14} /></button>
            </div>
          </div>
          <div className="heading-row">
            <div>
              <p className="eyebrow">{activeView === 'Dashboard' ? 'FINANCIAL OVERVIEW' : activeView.toUpperCase()}</p>
              <h1>{activeView === 'Dashboard' ? 'Dashboard Overview' : activeView}</h1>
              {activeView === 'Dashboard' && <p className="heading-subtitle">A clear view of your money, all in one place.</p>}
            </div>
            {activeView === 'Dashboard' && <div className="date-chip">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}<span>•</span><strong>{trendPeriod === 'day' ? 'Weekly' : trendPeriod === 'month' ? 'Monthly' : 'Yearly'}</strong></div>}
          </div>
        </header>

        {activeView === 'Dashboard' && (
          <>
            <section className="dashboard-grid">
              <div className="card statistics-card">
                <div className="card-head">
                  <div><p>PROFIT & SPENDING</p><h2>Statistics</h2></div>
                  <select aria-label="Expense trend period" value={trendPeriod} onChange={e => setTrendPeriod(e.target.value)}>
                    <option value="day">Last 7 days</option><option value="month">This month</option><option value="year">This year</option>
                  </select>
                </div>
                <div className="statistics-total"><strong>₹{chartTotals.profit.toLocaleString('en-IN')}</strong><span>Profit in selected period</span></div>
                <div className="statistics-legend"><span><i className="profit-dot"/>Profit</span><span><i className="expense-dot"/>Expenses</span></div>
                <div className="dashboard-bars">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} barGap={5} barCategoryGap="22%">
                      <CartesianGrid vertical={false} stroke="#292a2e" strokeDasharray="3 5"/>
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#85868c', fontSize: 10 }} />
                      <Tooltip formatter={value => `₹${Number(value).toLocaleString('en-IN')}`} contentStyle={{ background: '#202125', border: '1px solid #393a40', borderRadius: 10, color: '#f5f5f5' }}/>
                      <Bar dataKey="profit" fill="#90aaff" radius={[8, 8, 0, 0]} />
                      <Bar dataKey="expense" fill="#45464d" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card total-balance-card">
                <div className="card-head"><div><p>YOUR FINANCES</p><h2>Total Balance</h2></div><span className="balance-arrow"><TrendingUp size={17}/></span></div>
                <strong className="balance-amount">₹{totals.balance.toLocaleString('en-IN')}</strong>
                <span className="balance-caption">Regular income plus profit minus expenses</span>
                <div className="profile-income-summary">
                  <span>Regular income <small>included in balance · separate from transactions</small></span>
                  <strong>₹{Number(user?.incomeProfile?.amount || 0).toLocaleString('en-IN')} <small>/ {user?.incomeProfile?.incomeFrequency || 'Monthly'}</small></strong>
                </div>
                <div className="balance-preview">
                  <div className="preview-top"><span>SMARTSPEND</span><WalletCards size={21}/></div>
                  <span className="preview-label">All-time available balance</span>
                  <strong>₹{totals.balance.toLocaleString('en-IN')}</strong>
                  <div className="preview-footer"><span>Profit <b>₹{totals.profit.toLocaleString('en-IN')}</b></span><span>Spent <b>₹{totals.expense.toLocaleString('en-IN')}</b></span></div>
                </div>
              </div>

              <div className="card dashboard-transactions">
                <div className="card-head">
                  <div><p>YOUR ACTIVITY</p><h2>Transactions</h2></div>
                  <div className="transaction-head-actions"><button className="export-btn" onClick={exportCSV}><Download size={15}/>Export</button><button className="view-all-btn" onClick={() => setActiveView('Transactions')}>View all <span>→</span></button></div>
                </div>
                <div className="transactions-table-wrap">
                  <table className="transactions-table">
                    <thead><tr><th>Transaction</th><th>Date</th><th>Type</th><th className="amount-column">Amount</th><th aria-label="Actions"/></tr></thead>
                    <tbody>
                      {transactions.slice(0, 5).map(t => (
                        <tr key={t._id}>
                          <td><div className="table-transaction"><span className={`txn-icon ${t.type}`}>{t.type === 'expense' ? <TrendingDown size={16}/> : <TrendingUp size={16}/>}</span><span><strong>{t.description || t.category}</strong><small>{t.category}</small></span></div></td>
                          <td>{new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                          <td><span className={`type-badge ${t.type}`}>{t.type === 'profit' ? 'Profit' : t.type === 'income' ? 'Income' : 'Expense'}</span></td>
                          <td className={`amount-column ${t.type === 'expense' ? 'expense-text' : t.type === 'profit' ? 'profit-text' : 'income-text'}`}>{t.type === 'expense' ? '−' : '+'}₹{t.amount.toLocaleString('en-IN')}</td>
                          <td><button className="table-delete" title="Delete transaction" onClick={() => deleteTransaction(t._id)}>···</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!transactions.length && <div className="empty-state">No transactions yet. Add one to see it here.</div>}
                </div>
              </div>

              <div className="card category-card">
                <div className="card-head"><div><p>WHERE IT GOES</p><h2>Expense Categories</h2></div><PieChart size={18} className="card-head-icon"/></div>
                <div className="category-chart">
                  {categoryData.length ? <ResponsiveContainer width="100%" height={220}>
                    <RechartsPieChart>
                      <Tooltip formatter={value => `₹${Number(value).toLocaleString('en-IN')}`} contentStyle={{ background: '#202125', border: '1px solid #393a40', borderRadius: 10, color: '#f5f5f5' }}/>
                      <Legend verticalAlign="bottom" height={46} wrapperStyle={{ fontSize: 10, color: '#a2a3a8' }} />
                      <RechartsPie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="44%" innerRadius={48} outerRadius={77} paddingAngle={3}>
                        {categoryData.map(item => <Cell key={item.name} fill={item.fill} />)}
                      </RechartsPie>
                    </RechartsPieChart>
                  </ResponsiveContainer> : <div className="empty-chart">Add expenses to see your breakdown</div>}
                </div>
                <div className="budget-progress">
                  <div><span>Monthly budget</span><strong>{monthlyBudget > 0 ? `${Math.round(budgetUsage)}% used` : 'Not set'}</strong></div>
                  <div className="budget-track"><span style={{ width: `${budgetUsage}%` }}/></div>
                  <div className="budget-progress-footer"><span>₹{totals.expense.toLocaleString('en-IN')} spent</span><button onClick={() => setActiveView('Budgets')}>Manage budget ↗</button></div>
                </div>
              </div>
            </section>
            <section className="card recurring-card">
              <div className="card-head">
                <div><p>UPCOMING</p><h2>Recurring bills & income</h2></div>
                <button className="recurring-add-btn" onClick={() => setShowRecurringModal(true)}><Plus size={15}/>Add reminder</button>
              </div>
              <div className="recurring-list">
                {recurringItems.map(item => {
                  const dueDate = item.nextDueDate.slice(0, 10)
                  const isOverdue = dueDate < today
                  const isDueToday = dueDate === today
                  return (
                    <div className="recurring-row" key={item._id}>
                      <span className={`txn-icon ${item.type}`}>{item.type === 'income' ? <TrendingUp size={17}/> : <CalendarClock size={17}/>}</span>
                      <div className="recurring-details">
                        <strong>{item.description || item.category}</strong>
                        <span>{item.category} · {isOverdue ? 'Overdue' : isDueToday ? 'Due today' : 'Due'} {new Date(`${dueDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} at {item.dueTime || '09:00'}</span>
                      </div>
                      <strong className={item.type === 'income' ? 'income-text' : 'expense-text'}>
                        {item.type === 'income' ? '+' : '−'}₹{item.amount.toLocaleString('en-IN')}
                      </strong>
                      <button
                        className="recurring-complete-btn"
                        disabled={completingRecurringId === item._id}
                        onClick={() => completeRecurring(item)}
                      >
                        <Check size={14}/>{completingRecurringId === item._id ? 'Saving…' : item.type === 'income' ? 'Received' : 'Paid'}
                      </button>
                      <button className="recurring-delete-btn" title="Delete recurring reminder" onClick={() => deleteRecurring(item._id)}>
                        <Trash2 size={15}/>
                      </button>
                    </div>
                  )
                })}
                {!recurringItems.length && <div className="recurring-empty">No recurring reminders yet. Add rent, bills, subscriptions, or regular income.</div>}
              </div>
            </section>
          </>
        )}

        {activeView === 'Transactions' && (
          <section className="card page-card">
            <div className="card-head"><div><p>All activity</p><h2>Transactions</h2></div><button className="export-btn" onClick={exportCSV}><Download size={16}/>Export CSV</button></div>
            <div className="transaction-list">
              {transactions.map(t => (
                <div className="transaction" key={t._id}>
                  <div className={`txn-icon ${t.type}`}>{t.type === 'expense' ? <TrendingDown size={18}/> : <TrendingUp size={18}/>}</div>
                  <div className="txn-name"><strong>{t.description || t.category}</strong><span>{t.type === 'profit' ? 'Profit' : t.type === 'income' ? 'Income' : 'Expense'} · {t.category} · {new Date(t.date).toLocaleDateString()}</span></div>
                  <strong className={t.type === 'expense' ? 'expense-text' : t.type === 'profit' ? 'profit-text' : 'income-text'}>{t.type === 'expense' ? '-' : '+'}₹{t.amount.toLocaleString('en-IN')}</strong>
                  <button className="delete-btn" onClick={() => deleteTransaction(t._id)}>×</button>
                </div>
              ))}
              {!transactions.length && <div className="empty-state">No transactions yet</div>}
            </div>
          </section>
        )}

        {activeView === 'Budgets' && (
          <section className="card page-card">
            <div className="card-head"><div><p>Spending plan</p><h2>Monthly Budget</h2></div></div>
            <form className="budget-form" onSubmit={saveBudget}>
              <label>Monthly spending limit<input type="number" min="0" value={budgetLimit} onChange={e => setBudgetLimit(e.target.value)} required /></label>
              <button className="primary-btn" type="submit">Save budget</button>
            </form>
            <div className="budget-values wide-budget"><span>Spent this period<strong>₹{totals.expense.toLocaleString('en-IN')}</strong></span><span>Remaining<strong>₹{Math.max(monthlyBudget - totals.expense, 0).toLocaleString('en-IN')}</strong></span></div>
          </section>
        )}

        {activeView === 'Reports' && (
          <section className="reports-grid">
            <div className="card"><div className="card-head"><div><p>Summary</p><h2>Profit & Expenses</h2></div></div><div className="report-bars"><div><span>Profit</span><strong>₹{totals.profit.toLocaleString('en-IN')}</strong></div><div><span>Expenses</span><strong>₹{totals.expense.toLocaleString('en-IN')}</strong></div><div><span>Balance (includes profile income)</span><strong>₹{totals.balance.toLocaleString('en-IN')}</strong></div><div><span>Regular income profile</span><strong>₹{regularIncome.toLocaleString('en-IN')} / {user?.incomeProfile?.incomeFrequency || 'Monthly'}</strong></div></div></div>
            <div className="card"><div className="card-head"><div><p>Analytics</p><h2>Category Spending</h2></div><button className="export-btn" onClick={exportCSV}><Download size={16}/>CSV</button></div><div className="category-chart">{categoryData.length ? <ResponsiveContainer width="100%" height={270}><RechartsPieChart><Tooltip formatter={value => `₹${Number(value).toLocaleString('en-IN')}`} /><Legend verticalAlign="bottom" height={55} wrapperStyle={{ fontSize: 10 }} /><RechartsPie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="44%" innerRadius={45} outerRadius={78} paddingAngle={2}>{categoryData.map(item => <Cell key={item.name} fill={item.fill} />)}</RechartsPie></RechartsPieChart></ResponsiveContainer>:<div className="empty-chart">No expense data</div>}</div></div>
          </section>
        )}

        {activeView === 'Settings' && (
          <section className="card page-card settings-card">
            <div className="card-head"><div><p>Profile</p><h2>Account Settings</h2></div></div>
            <label>Full name<input value={user?.name || ''} readOnly /></label>
            <label>Email address<input value={user?.email || ''} readOnly /></label>
            <form className="income-settings-form" onSubmit={submitIncomeSettings}>
              <h3>Regular income</h3>
              <p>Included in the dashboard balance, but separate from Profit and Expense transaction totals.</p>
              {incomeSettingsError && <div className="auth-error" role="alert">{incomeSettingsError}</div>}
              <label>Income source
                <select value={incomeSetup.category} onChange={e => setIncomeSetup({ ...incomeSetup, category: e.target.value })}>
                  {incomeSources.map(source => <option key={source}>{source}</option>)}
                </select>
              </label>
              <label>Income amount
                <input type="number" min="0.01" step="0.01" placeholder="₹ 0" value={incomeSetup.amount} onChange={e => setIncomeSetup({ ...incomeSetup, amount: e.target.value })} required />
              </label>
              <label>Frequency
                <select value={incomeSetup.incomeFrequency} onChange={e => setIncomeSetup({ ...incomeSetup, incomeFrequency: e.target.value })}>
                  <option>Monthly</option><option>Annual</option>
                </select>
              </label>
              <button className="primary-btn" type="submit" disabled={savingIncomeSettings}>{savingIncomeSettings ? 'Saving…' : 'Save income'}</button>
            </form>
            <div className="setting-row"><div><strong>Budget alerts</strong><span>Notify when spending approaches the budget limit</span></div><input type="checkbox" defaultChecked /></div>
          </section>
        )}
      </main>

      <button className="floating-add" onClick={() => setShowModal(true)}><Plus size={22}/>Add transaction</button>
      {toast && <div className="toast" role="status">{toast}</div>}
      {deadlineReminders.length > 0 && (
        <div className="deadline-popup" role="alert">
          <button className="deadline-popup-close" aria-label="Dismiss reminder" onClick={() => setDeadlineReminders([])}><X size={17}/></button>
          <strong>{deadlineReminders.length === 1 ? 'Reminder due soon' : `${deadlineReminders.length} reminders due soon`}</strong>
          {deadlineReminders.map(item => (
            <p key={item._id}>{item.description || item.category} is due {new Date(`${item.nextDueDate.slice(0, 10)}T${item.dueTime || '09:00'}:00`).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
          ))}
        </div>
      )}

      {showSearch && (
        <div className="modal-backdrop" onMouseDown={() => setShowSearch(false)}>
          <div className="search-panel" onMouseDown={e => e.stopPropagation()}>
            <div className="modal-head"><h2>Search transactions</h2><button onClick={() => setShowSearch(false)}><X size={20}/></button></div>
            <input autoFocus className="search-input" placeholder="Search description, category or amount" value={search} onChange={e => setSearch(e.target.value)} />
            <div className="search-results">{filteredTransactions.map(t => <button key={t._id} onClick={() => { setShowSearch(false); setActiveView('Transactions') }}><span>{t.description || t.category}</span><strong>₹{t.amount.toLocaleString('en-IN')}</strong></button>)}{search && !filteredTransactions.length && <p>No matching transactions</p>}</div>
          </div>
        </div>
      )}

      {showNotifications && (
        <div className="modal-backdrop" onMouseDown={() => setShowNotifications(false)}>
          <div className="search-panel" onMouseDown={e => e.stopPropagation()}>
            <div className="modal-head"><h2>Notifications</h2><button onClick={() => setShowNotifications(false)}><X size={20}/></button></div>
            <div className="notification-item"><Bell size={18}/><div><strong>Monthly spending</strong><span>{monthlyBudget === 0 ? 'No monthly budget set yet' : totals.expense >= monthlyBudget ? 'You have reached your monthly budget' : `You have used ${Math.round(budgetUsage)}% of your monthly budget`}</span></div></div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="modal-backdrop" onMouseDown={() => setShowModal(false)}>
          <form className="transaction-modal" onSubmit={submitTransaction} onMouseDown={e => e.stopPropagation()}>
            <div className="modal-head"><h2>Add transaction</h2><button type="button" onClick={() => setShowModal(false)}><X size={20}/></button></div>
            <div className="type-switch">
              <button type="button" className={form.type === 'expense' ? 'selected' : ''} onClick={() => setForm({ ...form, type: 'expense', category: 'Food' })}>Expense</button>
              <button type="button" className={form.type === 'profit' ? 'selected' : ''} onClick={() => setForm({ ...form, type: 'profit', category: 'Sales' })}>Profit</button>
            </div>
            <label>Amount<input type="number" min="0.01" step="0.01" placeholder="₹ 0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required /></label>
            {form.type === 'profit' ? (
              <label>Profit category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{profitCategories.map(c => <option key={c}>{c}</option>)}</select></label>
            ) : (
              <label>Expense category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
            )}
            <label>Description<input placeholder={form.type === 'profit' ? 'e.g. Product sale' : 'What was this for?'} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
            <label>Date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required /></label>
            <button className="primary-btn" type="submit">Save transaction</button>
          </form>
        </div>
      )}

      {showRecurringModal && (
        <div className="modal-backdrop" onMouseDown={() => setShowRecurringModal(false)}>
          <form className="transaction-modal" onSubmit={submitRecurring} onMouseDown={e => e.stopPropagation()}>
            <div className="modal-head"><h2>Add recurring reminder</h2><button type="button" onClick={() => setShowRecurringModal(false)}><X size={20}/></button></div>
            <div className="type-switch">
              <button type="button" className={recurringForm.type === 'expense' ? 'selected' : ''} onClick={() => setRecurringForm({ ...recurringForm, type: 'expense', category: 'Bills & rent' })}>Bill / expense</button>
              <button type="button" className={recurringForm.type === 'income' ? 'selected' : ''} onClick={() => setRecurringForm({ ...recurringForm, type: 'income', category: 'Salary' })}>Income</button>
            </div>
            <label>Amount<input type="number" min="0.01" step="0.01" placeholder="₹ 0" value={recurringForm.amount} onChange={e => setRecurringForm({ ...recurringForm, amount: e.target.value })} required /></label>
            <label>{recurringForm.type === 'income' ? 'Income source' : 'Expense category'}
              <select value={recurringForm.category} onChange={e => setRecurringForm({ ...recurringForm, category: e.target.value })}>
                {(recurringForm.type === 'income' ? incomeSources : categories).map(category => <option key={category}>{category}</option>)}
              </select>
            </label>
            <label>Description<input maxLength="160" placeholder={recurringForm.type === 'income' ? 'e.g. Monthly salary' : 'e.g. Apartment rent'} value={recurringForm.description} onChange={e => setRecurringForm({ ...recurringForm, description: e.target.value })} /></label>
            <label>Next due date<input type="date" value={recurringForm.nextDueDate} onChange={e => setRecurringForm({ ...recurringForm, nextDueDate: e.target.value })} required /></label>
            <label>Reminder time<input type="time" value={recurringForm.dueTime} onChange={e => setRecurringForm({ ...recurringForm, dueTime: e.target.value })} required /></label>
            <p className="recurring-frequency-note">Repeats monthly. A pop-up appears within 24 hours of the due time. Mark it paid or received to add it to your transactions.</p>
            <button className="primary-btn" type="submit" disabled={savingRecurring}>{savingRecurring ? 'Saving…' : 'Save reminder'}</button>
          </form>
        </div>
      )}
    </div>
  )
}

export default App
