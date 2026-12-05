import { useEffect, useMemo, useState } from 'react'
import {
  ResponsiveContainer, Tooltip, XAxis,
  BarChart, Bar, CartesianGrid, Pie as RechartsPie,
  PieChart as RechartsPieChart, Cell, Legend
} from 'recharts'
import {
  LayoutDashboard, ArrowLeftRight, WalletCards, PieChart,
  Bell, Settings, Search, Plus, TrendingUp, TrendingDown,
  Download, ChevronDown, X, CalendarClock, Check, Trash2,
  BookOpen, Sparkles, Target, ShieldCheck
} from 'lucide-react'
import './App.css'

const LOCAL_DATA_KEY = 'smartspend_local_finances_v1'
const categories = ['Food', 'Transportation', 'Shopping', 'Education', 'Entertainment', 'Bills & rent', 'Healthcare']
const incomeSources = ['Salary', 'Freelance', 'Business', 'Investment', 'Other']
const profitCategories = ['Sales', 'Services', 'Business', 'Other']
const colors = ['#ff8a65', '#7c8cf7', '#f4bd50', '#43b7a6', '#a78bfa', '#ef798a', '#64a6bd']

function nextMonthlyDate(value) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`)
  const year = date.getUTCFullYear()
  const nextMonth = date.getUTCMonth() + 1
  const lastDay = new Date(Date.UTC(year, nextMonth + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, nextMonth, Math.min(date.getUTCDate(), lastDay)))
    .toISOString()
    .slice(0, 10)
}

function readLocalData() {
  const saved = localStorage.getItem(LOCAL_DATA_KEY)
  if (!saved) {
    return {
      transactions: [],
      budgets: [],
      recurringItems: [],
      incomeProfile: { amount: null, category: 'Salary', incomeFrequency: 'Monthly' }
    }
  }

  const data = JSON.parse(saved)
  return {
    transactions: Array.isArray(data.transactions) ? data.transactions : [],
    budgets: Array.isArray(data.budgets) ? data.budgets : [],
    recurringItems: Array.isArray(data.recurringItems) ? data.recurringItems : [],
    incomeProfile: {
      amount: null,
      category: 'Salary',
      incomeFrequency: 'Monthly',
      ...data.incomeProfile
    }
  }
}

function App() {
  const [localData, setLocalData] = useState(readLocalData)
  const transactions = localData.transactions
  const budgets = localData.budgets
  const recurringItems = localData.recurringItems
  const user = { name: 'Guest', email: 'Stored on this device', incomeProfile: localData.incomeProfile }
  const [incomeSetup, setIncomeSetup] = useState({
    amount: localData.incomeProfile.amount == null ? '' : String(localData.incomeProfile.amount),
    category: localData.incomeProfile.category,
    incomeFrequency: localData.incomeProfile.incomeFrequency
  })
  const [incomeSettingsError, setIncomeSettingsError] = useState('')
  const [deadlineReminders, setDeadlineReminders] = useState([])
  const [showModal, setShowModal] = useState(false)
  const [showRecurringModal, setShowRecurringModal] = useState(false)
  const [activeView, setActiveView] = useState('Saving Guide')
  const [showSearch, setShowSearch] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [search, setSearch] = useState('')
  const [budgetLimit, setBudgetLimit] = useState(() => String(
    localData.budgets.find(budget => budget.category === 'Overall')?.monthlyLimit ?? 0
  ))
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

  useEffect(() => {
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(localData))
  }, [localData])

  useEffect(() => {
    if (!recurringItems.length) return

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
  }, [recurringItems])

  const regularIncome = Number(user?.incomeProfile?.amount || 0)
  const totals = useMemo(() => {
    const income = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
    const profit = transactions.filter(t => t.type === 'profit').reduce((s, t) => s + t.amount, 0)
    const expense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    const balance = regularIncome + income + profit - expense
    return { income, profit, expense, balance, savings: balance }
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
      if (!['income', 'profit', 'expense'].includes(t.type)) return
      const date = new Date(t.date)
      const key = date.toISOString().slice(0, 10)
      grouped[key] ||= { income: 0, profit: 0, expense: 0 }
      grouped[key][t.type] += t.amount
    })

    if (trendPeriod === 'year') {
      return Array.from({ length: 12 }, (_, index) => {
        const monthStart = new Date(now.getFullYear(), index, 1)
        const keyPrefix = `${now.getFullYear()}-${String(index + 1).padStart(2, '0')}`
        const totals = Object.entries(grouped).reduce((sum, [key, value]) => {
          if (key.startsWith(keyPrefix)) {
            sum.income += value.income
            sum.profit += value.profit
            sum.expense += value.expense
          }
          return sum
        }, { income: 0, profit: 0, expense: 0 })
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
    }).map(point => ({ income: 0, profit: 0, expense: 0, ...point }))
  }, [transactions, trendPeriod])
  const chartTotals = trendData.reduce((sum, point) => ({
    income: sum.income + point.income,
    profit: sum.profit + point.profit,
    expense: sum.expense + point.expense
  }), { income: 0, profit: 0, expense: 0 })

  function openIncomeModal() {
    setForm(currentForm => ({ ...currentForm, type: 'income', category: 'Salary' }))
    setShowModal(true)
  }

  function submitIncomeSettings(e) {
    e.preventDefault()
    setIncomeSettingsError('')
    const amount = Number(incomeSetup.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      setIncomeSettingsError('Enter a valid income amount')
      return
    }

    setLocalData(data => ({
      ...data,
      incomeProfile: { ...incomeSetup, amount }
    }))
    notify('Income profile updated')
  }

  function submitTransaction(e) {
    e.preventDefault()
    const transaction = {
      _id: crypto.randomUUID(),
      ...form,
      amount: Number(form.amount),
      description: form.description.trim()
    }
    setLocalData(data => ({ ...data, transactions: [transaction, ...data.transactions] }))
    setShowModal(false)
    setForm({ type: 'expense', amount: '', category: 'Food', description: '', date: new Date().toISOString().slice(0, 10) })
    const savedType = form.type === 'income' ? 'Income' : form.type === 'profit' ? 'Profit' : 'Expense'
    notify(`${savedType} saved on this device`)
  }

  function notify(message) {
    setToast(message)
    window.setTimeout(() => setToast(''), 3000)
  }

  function submitRecurring(e) {
    e.preventDefault()
    const recurringItem = {
      _id: crypto.randomUUID(),
      ...recurringForm,
      amount: Number(recurringForm.amount),
      description: recurringForm.description.trim(),
      frequency: 'monthly'
    }
    setLocalData(data => ({ ...data, recurringItems: [...data.recurringItems, recurringItem] }))
    setShowRecurringModal(false)
    setRecurringForm({
      type: 'expense', amount: '', category: 'Bills & rent', description: '',
      nextDueDate: new Date().toISOString().slice(0, 10), dueTime: '09:00'
    })
    notify('Recurring reminder saved on this device')
  }

  function completeRecurring(item) {
    const dueDate = item.nextDueDate.slice(0, 10)
    const transaction = {
      _id: crypto.randomUUID(),
      type: item.type,
      amount: item.amount,
      category: item.category,
      description: item.description,
      date: dueDate,
      recurringId: item._id
    }
    setLocalData(data => ({
      ...data,
      transactions: [transaction, ...data.transactions],
      recurringItems: data.recurringItems.map(recurringItem => recurringItem._id === item._id
        ? { ...recurringItem, nextDueDate: nextMonthlyDate(dueDate) }
        : recurringItem)
    }))
    setDeadlineReminders(reminders => reminders.filter(reminder => reminder._id !== item._id))
    notify(item.type === 'income' ? 'Income recorded' : 'Payment recorded')
  }

  function deleteRecurring(id) {
    if (!window.confirm('Delete this recurring reminder?')) return
    setLocalData(data => ({
      ...data,
      recurringItems: data.recurringItems.filter(item => item._id !== id)
    }))
    setDeadlineReminders(reminders => reminders.filter(reminder => reminder._id !== id))
    notify('Recurring reminder deleted')
  }

  function saveBudget(e) {
    e.preventDefault()
    const now = new Date()
    const budget = {
      _id: crypto.randomUUID(),
      category: 'Overall',
      monthlyLimit: Number(budgetLimit),
      month: now.getMonth() + 1,
      year: now.getFullYear()
    }
    setLocalData(data => ({
      ...data,
      budgets: [...data.budgets.filter(item => item.category !== 'Overall'), budget]
    }))
    notify('Budget saved on this device')
  }

  function deleteTransaction(id) {
    setLocalData(data => ({
      ...data,
      transactions: data.transactions.filter(transaction => transaction._id !== id)
    }))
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
          <button title="Saving guide" className={activeView === 'Saving Guide' ? 'active' : ''} onClick={() => setActiveView('Saving Guide')}><BookOpen size={19}/>Saving guide</button>
          <button title="Dashboard" className={activeView === 'Dashboard' ? 'active' : ''} onClick={() => setActiveView('Dashboard')}><LayoutDashboard size={19} />Dashboard</button>
          <button title="Transactions" className={activeView === 'Transactions' ? 'active' : ''} onClick={() => setActiveView('Transactions')}><ArrowLeftRight size={19} />Transactions</button>
          <button title="Budgets" className={activeView === 'Budgets' ? 'active' : ''} onClick={() => setActiveView('Budgets')}><WalletCards size={19} />Budgets</button>
          <button title="Reports" className={activeView === 'Reports' ? 'active' : ''} onClick={() => setActiveView('Reports')}><PieChart size={19} />Reports</button>
        </nav>
        <div className="side-bottom">
          <button title="Notifications" onClick={() => setShowNotifications(true)}><Bell size={19} />Notifications</button>
          <button title="Settings" className={activeView === 'Settings' ? 'active' : ''} onClick={() => setActiveView('Settings')}><Settings size={19} />Settings</button>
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
              {activeView === 'Saving Guide' && <p className="heading-subtitle">Simple habits today can create more choices for tomorrow.</p>}
            </div>
            {activeView === 'Dashboard' && (
              <div className="dashboard-heading-actions">
                <button className="income-quick-btn" onClick={openIncomeModal}><Plus size={15}/>Add income</button>
                <div className="date-chip">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}<span>•</span><strong>{trendPeriod === 'day' ? 'Weekly' : trendPeriod === 'month' ? 'Monthly' : 'Yearly'}</strong></div>
              </div>
            )}
          </div>
        </header>

        {activeView === 'Saving Guide' && (
          <section className="saving-guide">
            <div className="saving-hero">
              <div className="saving-hero-copy">
                <span className="saving-kicker"><Sparkles size={15}/> YOUR FUTURE STARTS WITH A HABIT</span>
                <h2>Save a little today.<br/>Give your future more options.</h2>
                <p>Saving can help you handle surprises, work toward meaningful goals, and feel more prepared for the years ahead. You do not need to start big—consistency matters.</p>
                <div className="saving-hero-actions">
                  <button className="saving-cta" onClick={() => setActiveView('Dashboard')}><LayoutDashboard size={17}/>Explore your dashboard</button>
                  <button className="saving-income-cta" onClick={openIncomeModal}><Plus size={16}/>Add income</button>
                </div>
              </div>
              <div className="saving-hero-art" aria-hidden="true">
                <div className="saving-orbit saving-orbit-one"/>
                <div className="saving-orbit saving-orbit-two"/>
                <div className="saving-coin"><span>₹</span><small>YOUR NEXT GOAL</small></div>
                <div className="saving-star"><Sparkles size={19}/></div>
              </div>
            </div>

            <div className="saving-guide-heading">
              <div><p>GOOD MONEY HABITS</p><h2>Make your future easier, one step at a time</h2></div>
              <span>Small steps count</span>
            </div>

            <div className="saving-tips-grid">
              <article className="saving-tip-card">
                <span className="saving-tip-icon"><Target size={19}/></span>
                <span className="saving-tip-number">01</span>
                <h3>Give your savings a purpose</h3>
                <p>Name a goal—an emergency cushion, education, a home, or a future trip. A clear reason can make it easier to stay consistent.</p>
              </article>
              <article className="saving-tip-card">
                <span className="saving-tip-icon"><ShieldCheck size={19}/></span>
                <span className="saving-tip-number">02</span>
                <h3>Prepare for the unexpected</h3>
                <p>Even a modest emergency fund can help with surprise costs without immediately relying on borrowing. Build it gradually at a pace that suits you.</p>
              </article>
              <article className="saving-tip-card">
                <span className="saving-tip-icon"><TrendingUp size={19}/></span>
                <span className="saving-tip-number">03</span>
                <h3>Let time work in your favour</h3>
                <p>Starting early gives savings more time to grow. Investment returns are never guaranteed, so understand the risks before investing.</p>
              </article>
              <article className="saving-tip-card">
                <span className="saving-tip-icon"><WalletCards size={19}/></span>
                <span className="saving-tip-number">04</span>
                <h3>Make saving a routine</h3>
                <p>Try setting aside an affordable amount when money comes in, then review your spending and adjust as your situation changes.</p>
              </article>
            </div>

            <div className="saving-local-note">
              <ShieldCheck size={18}/>
              <p><strong>Your privacy:</strong> Dashboard entries are saved only in this browser on this device. They do not sync to other devices. Use Export in the dashboard to keep a copy of your transactions.</p>
            </div>
          </section>
        )}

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
                <div className="statistics-total"><strong>₹{(chartTotals.income + chartTotals.profit).toLocaleString('en-IN')}</strong><span>Income and profit in selected period</span></div>
                <div className="statistics-legend"><span><i className="income-dot"/>Income</span><span><i className="profit-dot"/>Profit</span><span><i className="expense-dot"/>Expenses</span></div>
                <div className="dashboard-bars">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} barGap={5} barCategoryGap="22%">
                      <CartesianGrid vertical={false} stroke="#292a2e" strokeDasharray="3 5"/>
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#85868c', fontSize: 10 }} />
                      <Tooltip formatter={value => `₹${Number(value).toLocaleString('en-IN')}`} contentStyle={{ background: '#202125', border: '1px solid #393a40', borderRadius: 10, color: '#f5f5f5' }}/>
                      <Bar dataKey="income" fill="#91c6aa" radius={[8, 8, 0, 0]} />
                      <Bar dataKey="profit" fill="#90aaff" radius={[8, 8, 0, 0]} />
                      <Bar dataKey="expense" fill="#45464d" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card total-balance-card">
                <div className="card-head"><div><p>YOUR FINANCES</p><h2>Total Balance</h2></div><span className="balance-arrow"><TrendingUp size={17}/></span></div>
                <strong className="balance-amount">₹{totals.balance.toLocaleString('en-IN')}</strong>
                <span className="balance-caption">Regular income, recorded income and profit minus expenses</span>
                <div className="profile-income-summary">
                  <span>Regular income <small>included in balance · separate from transactions</small></span>
                  <strong>₹{Number(user?.incomeProfile?.amount || 0).toLocaleString('en-IN')} <small>/ {user?.incomeProfile?.incomeFrequency || 'Monthly'}</small></strong>
                </div>
                <div className="balance-preview">
                  <div className="preview-top"><span>SMARTSPEND</span><WalletCards size={21}/></div>
                  <span className="preview-label">All-time available balance</span>
                  <strong>₹{totals.balance.toLocaleString('en-IN')}</strong>
                  <div className="preview-footer"><span>Income + profit <b>₹{(totals.income + totals.profit).toLocaleString('en-IN')}</b></span><span>Spent <b>₹{totals.expense.toLocaleString('en-IN')}</b></span></div>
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
                        onClick={() => completeRecurring(item)}
                      >
                        <Check size={14}/>{item.type === 'income' ? 'Received' : 'Paid'}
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
            <div className="card"><div className="card-head"><div><p>Summary</p><h2>Income, Profit & Expenses</h2></div></div><div className="report-bars"><div><span>Income transactions</span><strong>₹{totals.income.toLocaleString('en-IN')}</strong></div><div><span>Profit</span><strong>₹{totals.profit.toLocaleString('en-IN')}</strong></div><div><span>Expenses</span><strong>₹{totals.expense.toLocaleString('en-IN')}</strong></div><div><span>Balance</span><strong>₹{totals.balance.toLocaleString('en-IN')}</strong></div><div><span>Regular income profile</span><strong>₹{regularIncome.toLocaleString('en-IN')} / {user?.incomeProfile?.incomeFrequency || 'Monthly'}</strong></div></div></div>
            <div className="card"><div className="card-head"><div><p>Analytics</p><h2>Category Spending</h2></div><button className="export-btn" onClick={exportCSV}><Download size={16}/>CSV</button></div><div className="category-chart">{categoryData.length ? <ResponsiveContainer width="100%" height={270}><RechartsPieChart><Tooltip formatter={value => `₹${Number(value).toLocaleString('en-IN')}`} /><Legend verticalAlign="bottom" height={55} wrapperStyle={{ fontSize: 10 }} /><RechartsPie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="44%" innerRadius={45} outerRadius={78} paddingAngle={2}>{categoryData.map(item => <Cell key={item.name} fill={item.fill} />)}</RechartsPie></RechartsPieChart></ResponsiveContainer>:<div className="empty-chart">No expense data</div>}</div></div>
          </section>
        )}

        {activeView === 'Settings' && (
          <section className="card page-card settings-card">
            <div className="card-head"><div><p>Preferences</p><h2>Local Settings</h2></div></div>
            <div className="local-storage-info"><ShieldCheck size={19}/><p>Your dashboard data is stored in this browser on this device only. It is not uploaded or synced to other devices. Export your transactions regularly to keep a backup.</p></div>
            <form className="income-settings-form" onSubmit={submitIncomeSettings}>
              <h3>Regular income</h3>
              <p>Included in the dashboard balance, but separate from Profit and Expense transaction totals.</p>
              {incomeSettingsError && <div className="form-error" role="alert">{incomeSettingsError}</div>}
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
              <button className="primary-btn" type="submit">Save income</button>
            </form>
            <div className="setting-row"><div><strong>Budget alerts</strong><span>Notify when spending approaches the budget limit</span></div><input type="checkbox" defaultChecked /></div>
          </section>
        )}
      </main>

      {activeView !== 'Saving Guide' && (
        <button className="floating-add" onClick={() => setShowModal(true)}><Plus size={22}/>Add transaction</button>
      )}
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
            <div className="type-switch transaction-type-switch">
              <button type="button" className={form.type === 'expense' ? 'selected' : ''} onClick={() => setForm({ ...form, type: 'expense', category: 'Food' })}>Expense</button>
              <button type="button" className={form.type === 'profit' ? 'selected' : ''} onClick={() => setForm({ ...form, type: 'profit', category: 'Sales' })}>Profit</button>
              <button type="button" className={form.type === 'income' ? 'selected' : ''} onClick={() => setForm({ ...form, type: 'income', category: 'Salary' })}>Income</button>
            </div>
            <label>Amount<input type="number" min="0.01" step="0.01" placeholder="₹ 0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required /></label>
            {form.type === 'income' ? (
              <label>Income source<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{incomeSources.map(source => <option key={source}>{source}</option>)}</select></label>
            ) : form.type === 'profit' ? (
              <label>Profit category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{profitCategories.map(c => <option key={c}>{c}</option>)}</select></label>
            ) : (
              <label>Expense category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
            )}
            <label>Description<input placeholder={form.type === 'income' ? 'e.g. Monthly salary' : form.type === 'profit' ? 'e.g. Product sale' : 'What was this for?'} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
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
            <button className="primary-btn" type="submit">Save reminder</button>
          </form>
        </div>
      )}
    </div>
  )
}

export default App
