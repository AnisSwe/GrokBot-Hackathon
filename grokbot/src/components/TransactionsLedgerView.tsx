import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Download,
  Pause,
  Play,
  Plus,
  Search,
} from 'lucide-react';
import { EvaluatedTransaction, MerchantCategory, SeverityLevel } from '../types/fraud';
import { exportTransactionsCsv } from '../engine/anomalyEngine';
import { DispositionText, SeverityText } from './StatusIndicator';

interface TransactionsLedgerViewProps {
  transactions: EvaluatedTransaction[];
  isStreaming: boolean;
  onToggleStream: () => void;
  onInjectAnomaly: () => void;
  onInspectTransaction: (tx: EvaluatedTransaction) => void;
}

type SortField = 'timestamp' | 'amount' | 'riskScore' | 'zScore';

export function TransactionsLedgerView({
  transactions,
  isStreaming,
  onToggleStream,
  onInjectAnomaly,
  onInspectTransaction,
}: TransactionsLedgerViewProps) {
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | SeverityLevel>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MerchantCategory>('all');
  const [sortField, setSortField] = useState<SortField>('timestamp');
  const [sortAsc, setSortAsc] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (severityFilter !== 'all' && tx.severity !== severityFilter) return false;
        if (categoryFilter !== 'all' && tx.merchantCategory !== categoryFilter) return false;
        if (!q) return true;
        return (
          tx.id.toLowerCase().includes(q) ||
          tx.accountHolder.toLowerCase().includes(q) ||
          tx.accountId.toLowerCase().includes(q) ||
          tx.merchant.toLowerCase().includes(q) ||
          tx.ipAddress.includes(q) ||
          tx.country.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'timestamp') {
          cmp = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
        } else if (sortField === 'amount') {
          cmp = a.amount - b.amount;
        } else if (sortField === 'riskScore') {
          cmp = a.riskScore - b.riskScore;
        } else {
          cmp = a.zScore - b.zScore;
        }
        return sortAsc ? cmp : -cmp;
      });
  }, [transactions, search, severityFilter, categoryFilter, sortField, sortAsc]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sentinel-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const categories: MerchantCategory[] = [
    'Wire Transfer',
    'Crypto Exchange',
    'Cross-Border ACH',
    'Digital Goods',
    'Cloud Infrastructure',
    'Travel & Airline',
    'Retail POS',
  ];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs min-w-[200px]">
            <Search
              className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, account, merchant, IP..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Segmented Severity Filter */}
          <div
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
            role="group"
            aria-label="Filter by severity"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'critical', label: 'Critical' },
                { id: 'elevated', label: 'Review' },
                { id: 'nominal', label: 'Cleared' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSeverityFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  severityFilter === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | MerchantCategory)}
            aria-label="Filter by merchant category"
            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleStream}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              isStreaming
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-500'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {isStreaming ? (
              <>
                <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse" aria-hidden="true" />
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause Stream
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start Stream
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onInjectAnomaly}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Inject Anomaly
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {/* High-Density Transaction Data Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            Showing {filtered.length} of {transactions.length} screened transactions
          </span>
          <span>Click any row to open forensic telemetry</span>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No transactions match your active filters
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Clear your search query or switch back to All severities to inspect the stream.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSeverityFilter('all');
                setCategoryFilter('all');
              }}
              className="mt-4 px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() => handleSort('timestamp')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
                    >
                      Time / ID
                      <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Account</th>
                  <th className="py-2.5 px-3">Merchant &amp; Rail</th>
                  <th className="py-2.5 px-3">Geo / IP</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('amount')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
                    >
                      Amount
                      <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('zScore')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
                    >
                      Z-Score
                      <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleSort('riskScore')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
                    >
                      Risk Score
                      <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4">Disposition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {filtered.map((tx) => (
                  <tr
                    key={tx.id}
                    onClick={() => onInspectTransaction(tx)}
                    className="h-11 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-4 whitespace-nowrap">
                      <div className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                        {tx.id}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                        {new Date(tx.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: false,
                        })}
                      </div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[165px]">
                        {tx.accountHolder}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {tx.accountId}
                      </div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="text-slate-900 dark:text-slate-100 truncate max-w-[175px]">
                        {tx.merchant}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tx.merchantCategory}
                      </div>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-mono text-slate-700 dark:text-slate-300">
                        {tx.city}, {tx.country}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                        {tx.ipAddress}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                      ${tx.amount.toLocaleString()}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        tx.zScore >= 2.5
                          ? 'font-semibold text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tx.zScore >= 0 ? '+' : ''}
                      {tx.zScore.toFixed(2)}σ
                    </td>
                    <td className="py-2 px-3">
                      <SeverityText severity={tx.severity} score={tx.riskScore} />
                    </td>
                    <td className="py-2 px-4">
                      <DispositionText disposition={tx.analystDisposition} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
