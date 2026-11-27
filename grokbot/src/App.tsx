import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  LayoutDashboard,
  ListFilter,
  Menu,
  Moon,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  buildHourlyBuckets,
  DEFAULT_RULE_CONFIG,
  evaluateTransaction,
  generateInitialTransactions,
  generateLiveTransaction,
} from './engine/anomalyEngine';
import {
  AnalystDisposition,
  EvaluatedTransaction,
  RuleEngineConfig,
} from './types/fraud';
import { OverviewView } from './components/OverviewView';
import { TransactionsLedgerView } from './components/TransactionsLedgerView';
import { InvestigationQueueView } from './components/InvestigationQueueView';
import { RulesAndBatchView } from './components/RulesAndBatchView';
import { TransactionInspector } from './components/TransactionInspector';

type NavView = 'overview' | 'transactions' | 'cases' | 'rules';

const RULES_STORAGE_KEY = 'sentinel_rule_config_v1';
const THEME_STORAGE_KEY = 'sentinel_theme_v1';
const ANALYST_AVATAR_PATH = '/src/assets/images/avatar_risk_analyst_1795771876889.jpg';

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [rules, setRules] = useState<RuleEngineConfig>(() => {
    try {
      const saved = localStorage.getItem(RULES_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as RuleEngineConfig) : DEFAULT_RULE_CONFIG;
    } catch {
      return DEFAULT_RULE_CONFIG;
    }
  });

  const [transactions, setTransactions] = useState<EvaluatedTransaction[]>(() =>
    generateInitialTransactions(rules)
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [externalInspected, setExternalInspected] = useState<EvaluatedTransaction | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [isDark]);

  // Live stream interval when active
  useEffect(() => {
    if (!isStreaming) return;
    const timer = window.setInterval(() => {
      setTransactions((prev) => [generateLiveTransaction(rules, false), ...prev]);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [isStreaming, rules]);

  const buckets = useMemo(() => buildHourlyBuckets(transactions), [transactions]);

  const pendingQueueCount = useMemo(
    () =>
      transactions.filter(
        (t) =>
          (t.riskScore >= rules.reviewCutoff || t.analystDisposition === 'escalated') &&
          t.analystDisposition === 'pending'
      ).length,
    [transactions, rules.reviewCutoff]
  );

  const inspectedTransaction = useMemo(() => {
    if (externalInspected) return externalInspected;
    if (!inspectedId) return null;
    return transactions.find((t) => t.id === inspectedId) ?? null;
  }, [inspectedId, externalInspected, transactions]);

  const handleApplyRules = (nextRules: RuleEngineConfig) => {
    setRules(nextRules);
    try {
      localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(nextRules));
    } catch {
      // Ignore storage errors
    }
    setTransactions((prev) =>
      prev.map((tx) => {
        const reEvaluated = evaluateTransaction(
          tx,
          nextRules,
          tx.analystDisposition,
          tx.auditTrail
        );
        return reEvaluated;
      })
    );
  };

  const handleUpdateDisposition = (
    txId: string,
    disposition: AnalystDisposition,
    note: string
  ) => {
    const actionLabel =
      disposition === 'approved'
        ? 'Approved & Whitelisted'
        : disposition === 'escalated'
          ? 'Escalated to Fraud Ops'
          : 'Confirmed Block';

    const newEntry = {
      id: `AUD-${txId}-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actor: 'Elena Vance',
      action: actionLabel,
      note,
    };

    setTransactions((prev) =>
      prev.map((tx) =>
        tx.id === txId
          ? {
              ...tx,
              analystDisposition: disposition,
              auditTrail: [...tx.auditTrail, newEntry],
            }
          : tx
      )
    );

    if (externalInspected?.id === txId) {
      setExternalInspected((prev) =>
        prev
          ? {
              ...prev,
              analystDisposition: disposition,
              auditTrail: [...prev.auditTrail, newEntry],
            }
          : null
      );
    }
  };

  const handleInjectAnomaly = () => {
    const injected = generateLiveTransaction(rules, true);
    setTransactions((prev) => [injected, ...prev]);
    setExternalInspected(null);
    setInspectedId(injected.id);
  };

  const handleInspect = (tx: EvaluatedTransaction) => {
    const inMain = transactions.some((item) => item.id === tx.id);
    if (inMain) {
      setExternalInspected(null);
      setInspectedId(tx.id);
    } else {
      setInspectedId(null);
      setExternalInspected(tx);
    }
  };

  const navItems: Array<{
    id: NavView;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'transactions', label: 'Live Ledger', icon: ListFilter },
    {
      id: 'cases',
      label: 'Investigation Queue',
      icon: ShieldCheck,
      count: pendingQueueCount,
    },
    { id: 'rules', label: 'Rules & Batch Scan', icon: SlidersHorizontal },
  ];

  const viewTitles: Record<NavView, string> = {
    overview: 'Risk Overview',
    transactions: 'Live Transaction Ledger',
    cases: 'Investigation Queue',
    rules: 'Detection Rules & Batch Scan',
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar (240px) */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        <div className="h-14 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            Sentinel
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Analyst Profile Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
          {!avatarFailed ? (
            <img
              src={ANALYST_AVATAR_PATH}
              alt="Elena Vance"
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-9 w-9 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="h-9 w-9 rounded-md bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
              EV
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              Elena Vance
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Lead Fraud Analyst
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 md:hidden bg-slate-950/40"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-64 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-base font-bold tracking-tight">
                Sentinel
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium rounded-md ${
                      active
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 md:pl-60 flex flex-col min-w-0">
        {/* Top Header Contract: Breadcrumb on left + at most 1-2 actions on right */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline whitespace-nowrap">Sentinel</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {viewTitles[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsStreaming((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isStreaming
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200'
              }`}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              {isStreaming ? 'Live Stream Active' : 'Start Live Stream'}
            </button>

            <button
              type="button"
              onClick={handleInjectAnomaly}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Inject Anomaly
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeView === 'overview' && (
            <OverviewView
              transactions={transactions}
              buckets={buckets}
              rules={rules}
              onInspectTransaction={handleInspect}
              onNavigate={setActiveView}
            />
          )}

          {activeView === 'transactions' && (
            <TransactionsLedgerView
              transactions={transactions}
              isStreaming={isStreaming}
              onToggleStream={() => setIsStreaming((prev) => !prev)}
              onInjectAnomaly={handleInjectAnomaly}
              onInspectTransaction={handleInspect}
            />
          )}

          {activeView === 'cases' && (
            <InvestigationQueueView
              transactions={transactions}
              onUpdateDisposition={handleUpdateDisposition}
            />
          )}

          {activeView === 'rules' && (
            <RulesAndBatchView
              rules={rules}
              transactions={transactions}
              onApplyRules={handleApplyRules}
              onInspectTransaction={handleInspect}
            />
          )}
        </main>
      </div>

      {/* Slide-Over Forensic Inspector Drawer */}
      <TransactionInspector
        transaction={inspectedTransaction}
        allTransactions={transactions}
        onClose={() => {
          setInspectedId(null);
          setExternalInspected(null);
        }}
        onUpdateDisposition={handleUpdateDisposition}
        onSelectTransaction={handleInspect}
      />
    </div>
  );
}
