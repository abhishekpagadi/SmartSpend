import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ResponsiveContainer, Tooltip, XAxis,
  BarChart, Bar, CartesianGrid, Pie as RechartsPie,
  PieChart as RechartsPieChart, Cell, Legend
} from 'recharts'
import {
  LayoutDashboard, ArrowLeftRight, WalletCards, PieChart,
  Bell, Settings, Search, Plus, TrendingUp, TrendingDown,
  Download, ChevronDown, LogOut, X
} from 'lucide-react'
import './App.css'

const API = 'http://localhost:5000/api'
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID
const categories = ['Food', 'Transportation', 'Shopping', 'Education', 'Entertainment', 'Bills & rent', 'Healthcare']
const colors = ['#ff8a65', '#7c8cf7', '#f4bd50', '#43b7a6', '#a78bfa', '#ef798a', '#64a6bd']

function App() {
  const [token, setToken] = useState(localStorage.getItem('expense_token'))
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('expense_user') || 'null'))
  const [authReady, setAuthReady] = useState(!localStorage.getItem('expense_token'))
  const [needsIncomeSetup, setNeedsIncomeSetup] = useState(false)
  const [incomeSetup, setIncomeSetup] = useState({
    amount: '', category: 'Salary', incomeFrequency: 'Monthly',
    date: new Date().toISOString().slice(0, 10)
  })
  const [incomeSetupError, setIncomeSetupError] = useState('')
  const [savingIncomeSetup, setSavingIncomeSetup] = useState(false)
  const [transactions, setTransactions] = useState([])
  const [budgets, setBudgets] = useState([])
  const [authError, setAuthError] = useState('')
  const googleButtonRef = useRef(null)
  const [showModal, setShowModal] = useState(false)
  const [activeView, setActiveView] = useState('Dashboard')
  const [showSearch, setShowSearch] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [search, setSearch] = useState('')
  const [budgetLimit, setBudgetLimit] = useState('0')
  const [toast, setToast] = useState('')
  const [trendPeriod, setTrendPeriod] = useState('month')
  const [form, setForm] = useState({
    type: 'expense', amount: '', category: 'Food', description: '',
    date: new Date().toISOString().slice(0, 10), incomeFrequency: 'Monthly'
  })

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
  const loadData = async () => {
    if (!token || needsIncomeSetup) return
    try {
      const [txnRes, budgetRes] = await Promise.all([
        fetch(`${API}/transactions`, { headers }),
        fetch(`${API}/budgets`, { headers })
      ])
      if (txnRes.status === 401) return logout()
      setTransactions(await txnRes.json())
      const loadedBudgets = await budgetRes.json()
      setBudgets(loadedBudgets)
      const overall = loadedBudgets.find(b => b.category === 'Overall')
      if (overall) setBudgetLimit(String(overall.monthlyLimit))
    } catch { setAuthError('Cannot reach the server') }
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
    if (token) return
    if (!GOOGLE_CLIENT_ID) {
      setAuthError('Add VITE_GOOGLE_CLIENT_ID to frontend/.env to enable Google sign-in.')
      return
    }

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

  const totals = useMemo(() => {
    const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
    const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    return { income, expense, balance: income - expense, savings: income - expense }
  }, [transactions])

  const categoryData = useMemo(() => categories.map((category, index) => ({
    name: category,
    value: transactions.filter(t => t.type === 'expense' && t.category === category).reduce((s, t) => s + t.amount, 0),
    fill: colors[index]
  })).filter(item => item.value > 0), [transactions])

  const trendData = useMemo(() => {
    const now = new Date()
    const grouped = {}
    transactions.forEach(t => {
      const date = new Date(t.date)
      const key = date.toISOString().slice(0, 10)
      grouped[key] ||= { income: 0, expense: 0 }
      grouped[key][t.type] += t.amount
    })

    if (trendPeriod === 'year') {
      return Array.from({ length: 12 }, (_, index) => {
        const monthStart = new Date(now.getFullYear(), index, 1)
        const keyPrefix = `${now.getFullYear()}-${String(index + 1).padStart(2, '0')}`
        const totals = Object.entries(grouped).reduce((sum, [key, value]) => {
          if (key.startsWith(keyPrefix)) {
            sum.income += value.income
            sum.expense += value.expense
          }
          return sum
        }, { income: 0, expense: 0 })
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
    }).map(point => ({ income: 0, expense: 0, ...point }))
  }, [transactions, trendPeriod])
  const chartTotals = trendData.reduce((sum, point) => ({
    income: sum.income + point.income,
    expense: sum.expense + point.expense
  }), { income: 0, expense: 0 })

  function logout() {
    localStorage.removeItem('expense_token')
    localStorage.removeItem('expense_user')
    setToken(null)
    setUser(null)
    setNeedsIncomeSetup(false)
    setAuthReady(true)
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
      setNeedsIncomeSetup(false)
    } catch {
      setIncomeSetupError('Could not connect to the server. Please try again.')
    } finally {
      setSavingIncomeSetup(false)
    }
  }

  async function submitTransaction(e) {
    e.preventDefault()
    const res = await fetch(`${API}/transactions`, {
      method: 'POST', headers, body: JSON.stringify({
        ...form,
        amount: Number(form.amount),
        incomeFrequency: form.type === 'income' ? form.incomeFrequency : null
      })
    })
    if (res.ok) {
      setShowModal(false)
      setForm({ type: 'expense', amount: '', category: 'Food', description: '', date: new Date().toISOString().slice(0, 10), incomeFrequency: 'Monthly' })
      loadData()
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
      setToast('Budget saved successfully')
      window.setTimeout(() => setToast(''), 3000)
    } else {
      setToast('Could not save budget')
      window.setTimeout(() => setToast(''), 3000)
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
        <h1>Welcome to SmartSpend</h1>
        <p>Continue with your Google account. New users are registered automatically.</p>
        {authError && <div className="auth-error">{authError}</div>}
        {GOOGLE_CLIENT_ID
          ? <div className="google-signin-button" ref={googleButtonRef} />
          : <button className="google-signin-placeholder" type="button" disabled><strong>G</strong>Continue with Google</button>}
        <p className="auth-footnote">Only verified Google accounts can sign in.</p>
      </div>
    </div>
  )

  if (needsIncomeSetup) return (
    <div className="auth-page">
      <div className="auth-brand"><div className="logo-mark">S</div><span>SmartSpend</span></div>
      <div className="auth-card onboarding-card">
        <h1>Set up your income</h1>
        <p>Tell us about your income to get your SmartSpend dashboard started.</p>
        {incomeSetupError && <div className="auth-error" role="alert">{incomeSetupError}</div>}
        <form className="onboarding-form" onSubmit={submitIncomeSetup}>
          <label>Income source
            <select value={incomeSetup.category} onChange={e => setIncomeSetup({ ...incomeSetup, category: e.target.value })}>
              {['Salary', 'Freelance', 'Business', 'Investment', 'Other'].map(source => <option key={source}>{source}</option>)}
            </select>
          </label>
          <label>Income amount
            <input type="number" min="1" step="0.01" placeholder="₹ 0" value={incomeSetup.amount} onChange={e => setIncomeSetup({ ...incomeSetup, amount: e.target.value })} required />
          </label>
          <label>Income frequency
            <select value={incomeSetup.incomeFrequency} onChange={e => setIncomeSetup({ ...incomeSetup, incomeFrequency: e.target.value })}>
              <option>Monthly</option><option>Annual</option>
            </select>
          </label>
          <label>Income start date
            <input type="date" value={incomeSetup.date} onChange={e => setIncomeSetup({ ...incomeSetup, date: e.target.value })} required />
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
                  <div><p>INCOME & SPENDING</p><h2>Statistics</h2></div>
                  <select aria-label="Expense trend period" value={trendPeriod} onChange={e => setTrendPeriod(e.target.value)}>
                    <option value="day">Last 7 days</option><option value="month">This month</option><option value="year">This year</option>
                  </select>
                </div>
                <div className="statistics-total"><strong>₹{chartTotals.income.toLocaleString('en-IN')}</strong><span>Income in selected period</span></div>
                <div className="statistics-legend"><span><i className="income-dot"/>Income</span><span><i className="expense-dot"/>Expenses</span></div>
                <div className="dashboard-bars">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} barGap={5} barCategoryGap="22%">
                      <CartesianGrid vertical={false} stroke="#292a2e" strokeDasharray="3 5"/>
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#85868c', fontSize: 10 }} />
                      <Tooltip formatter={value => `₹${Number(value).toLocaleString('en-IN')}`} contentStyle={{ background: '#202125', border: '1px solid #393a40', borderRadius: 10, color: '#f5f5f5' }}/>
                      <Bar dataKey="income" fill="#90aaff" radius={[8, 8, 0, 0]} />
                      <Bar dataKey="expense" fill="#45464d" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card total-balance-card">
                <div className="card-head"><div><p>YOUR FINANCES</p><h2>Total Balance</h2></div><span className="balance-arrow"><TrendingUp size={17}/></span></div>
                <strong className="balance-amount">₹{totals.balance.toLocaleString('en-IN')}</strong>
                <span className="balance-caption">Income minus expenses</span>
                <div className="balance-preview">
                  <div className="preview-top"><span>SMARTSPEND</span><WalletCards size={21}/></div>
                  <span className="preview-label">All-time available balance</span>
                  <strong>₹{totals.balance.toLocaleString('en-IN')}</strong>
                  <div className="preview-footer"><span>Income <b>₹{totals.income.toLocaleString('en-IN')}</b></span><span>Spent <b>₹{totals.expense.toLocaleString('en-IN')}</b></span></div>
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
                          <td><div className="table-transaction"><span className={`txn-icon ${t.type}`}>{t.type === 'income' ? <TrendingUp size={16}/> : <TrendingDown size={16}/>}</span><span><strong>{t.description || t.category}</strong><small>{t.category}</small></span></div></td>
                          <td>{new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                          <td><span className={`type-badge ${t.type}`}>{t.type}</span></td>
                          <td className={`amount-column ${t.type === 'income' ? 'income-text' : 'expense-text'}`}>{t.type === 'income' ? '+' : '−'}₹{t.amount.toLocaleString('en-IN')}</td>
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
          </>
        )}

        {activeView === 'Transactions' && (
          <section className="card page-card">
            <div className="card-head"><div><p>All activity</p><h2>Transactions</h2></div><button className="export-btn" onClick={exportCSV}><Download size={16}/>Export CSV</button></div>
            <div className="transaction-list">
              {transactions.map(t => (
                <div className="transaction" key={t._id}>
                  <div className={`txn-icon ${t.type}`}>{t.type === 'income' ? <TrendingUp size={18}/> : <TrendingDown size={18}/>}</div>
                  <div className="txn-name"><strong>{t.description || t.category}</strong><span>{t.category} • {t.incomeFrequency ? `${t.incomeFrequency} income • ` : ''}{new Date(t.date).toLocaleDateString()}</span></div>
                  <strong className={t.type === 'income' ? 'income-text' : 'expense-text'}>{t.type === 'income' ? '+' : '-'}₹{t.amount.toLocaleString('en-IN')}</strong>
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
            <div className="card"><div className="card-head"><div><p>Summary</p><h2>Income vs Expenses</h2></div></div><div className="report-bars"><div><span>Income</span><strong>₹{totals.income.toLocaleString('en-IN')}</strong></div><div><span>Expenses</span><strong>₹{totals.expense.toLocaleString('en-IN')}</strong></div><div><span>Savings</span><strong>₹{totals.savings.toLocaleString('en-IN')}</strong></div></div></div>
            <div className="card"><div className="card-head"><div><p>Analytics</p><h2>Category Spending</h2></div><button className="export-btn" onClick={exportCSV}><Download size={16}/>CSV</button></div><div className="category-chart">{categoryData.length ? <ResponsiveContainer width="100%" height={270}><RechartsPieChart><Tooltip formatter={value => `₹${Number(value).toLocaleString('en-IN')}`} /><Legend verticalAlign="bottom" height={55} wrapperStyle={{ fontSize: 10 }} /><RechartsPie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="44%" innerRadius={45} outerRadius={78} paddingAngle={2}>{categoryData.map(item => <Cell key={item.name} fill={item.fill} />)}</RechartsPie></RechartsPieChart></ResponsiveContainer>:<div className="empty-chart">No expense data</div>}</div></div>
          </section>
        )}

        {activeView === 'Settings' && (
          <section className="card page-card settings-card">
            <div className="card-head"><div><p>Profile</p><h2>Account Settings</h2></div></div>
            <label>Full name<input value={user?.name || ''} readOnly /></label>
            <label>Email address<input value={user?.email || ''} readOnly /></label>
            <div className="setting-row"><div><strong>Budget alerts</strong><span>Notify when spending approaches the budget limit</span></div><input type="checkbox" defaultChecked /></div>
          </section>
        )}
      </main>

      <button className="floating-add" onClick={() => setShowModal(true)}><Plus size={22}/>Add transaction</button>
      {toast && <div className="toast" role="status">{toast}</div>}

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
              <button type="button" className={form.type === 'income' ? 'selected' : ''} onClick={() => setForm({ ...form, type: 'income', category: 'Salary' })}>Income</button>
            </div>
            <label>Amount<input type="number" min="1" placeholder="₹ 0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required /></label>
            {form.type === 'income' ? (
              <>
                <label>Income source<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{['Salary','Freelance','Business','Investment','Other'].map(c => <option key={c}>{c}</option>)}</select></label>
                <label>Income frequency<select value={form.incomeFrequency} onChange={e => setForm({ ...form, incomeFrequency: e.target.value })}><option>Monthly</option><option>Annual</option></select></label>
              </>
            ) : (
              <label>Expense category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
            )}
            <label>Description<input placeholder={form.type === 'income' ? 'e.g. December salary' : 'What was this for?'} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
            <label>Date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required /></label>
            <button className="primary-btn" type="submit">Save transaction</button>
          </form>
        </div>
      )}
    </div>
  )
}

export default App
