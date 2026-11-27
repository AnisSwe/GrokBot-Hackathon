import { useMemo, useState } from 'react';
import { HourlyBucket } from '../types/fraud';

interface AnomalyTimeChartProps {
  buckets: HourlyBucket[];
  reviewCutoff: number;
  criticalCutoff: number;
}

export function AnomalyTimeChart({
  buckets,
  reviewCutoff,
  criticalCutoff,
}: AnomalyTimeChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 820;
  const height = 240;
  const padLeft = 42;
  const padRight = 42;
  const padTop = 18;
  const padBottom = 32;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const maxCount = useMemo(
    () => Math.max(4, ...buckets.map((b) => b.totalCount)),
    [buckets]
  );

  const stepX = buckets.length > 1 ? plotWidth / buckets.length : plotWidth;
  const barWidth = Math.max(8, Math.min(20, stepX * 0.56));

  const yForScore = (score: number) =>
    padTop + plotHeight - (Math.min(100, Math.max(0, score)) / 100) * plotHeight;

  const yForCount = (count: number) =>
    padTop + plotHeight - (count / maxCount) * (plotHeight * 0.85);

  const linePoints = buckets
    .map((b, i) => {
      const x = padLeft + i * stepX + stepX / 2;
      const y = yForScore(b.maxRiskScore);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const hovered = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            24-Hour Transaction Volume &amp; Peak Risk Trajectory
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Hourly screened count alongside maximum composite anomaly score per window
          </p>
        </div>

        <div className="flex items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2.5 w-2.5 bg-slate-300 dark:bg-slate-600 inline-block" />
            Screened Volume
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-2.5 w-2.5 bg-red-600 dark:bg-red-500 inline-block" />
            Flagged Events
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-0.5 w-4 bg-blue-600 dark:bg-blue-400 inline-block" />
            Peak Risk Score
          </span>
        </div>
      </div>

      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[600px] select-none"
          role="img"
          aria-label="24 hour transaction volume and peak anomaly risk score chart"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Horizontal gridlines (risk score scale: 0, 25, 50, 75, 100) */}
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = yForScore(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                />
                <text
                  x={width - padRight + 8}
                  y={y + 3}
                  className="fill-slate-400 dark:fill-slate-500 font-mono text-[10px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Left Y-axis volume ticks */}
          {[0, Math.ceil(maxCount / 2), maxCount].map((vol) => {
            const y = yForCount(vol);
            return (
              <text
                key={`v-${vol}`}
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 font-mono text-[10px]"
              >
                {vol}
              </text>
            );
          })}

          {/* Review & Critical threshold dashed reference lines */}
          <line
            x1={padLeft}
            y1={yForScore(reviewCutoff)}
            x2={width - padRight}
            y2={yForScore(reviewCutoff)}
            className="stroke-amber-500/70"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <line
            x1={padLeft}
            y1={yForScore(criticalCutoff)}
            x2={width - padRight}
            y2={yForScore(criticalCutoff)}
            className="stroke-red-500/70"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Volume Bars */}
          {buckets.map((bucket, idx) => {
            const cx = padLeft + idx * stepX + stepX / 2;
            const x = cx - barWidth / 2;
            const totalY = yForCount(bucket.totalCount);
            const baseY = padTop + plotHeight;
            const totalH = Math.max(0, baseY - totalY);
            const flaggedH =
              bucket.totalCount > 0
                ? Math.max(0, (bucket.flaggedCount / maxCount) * (plotHeight * 0.85))
                : 0;

            const isHovered = hoveredIdx === idx;

            return (
              <g key={bucket.hourLabel}>
                {isHovered && (
                  <rect
                    x={padLeft + idx * stepX}
                    y={padTop}
                    width={stepX}
                    height={plotHeight}
                    className="fill-slate-100 dark:fill-slate-800/60"
                  />
                )}
                {totalH > 0 && (
                  <rect
                    x={x}
                    y={totalY}
                    width={barWidth}
                    height={totalH}
                    rx={2}
                    className="fill-slate-200 dark:fill-slate-700"
                  />
                )}
                {flaggedH > 0 && (
                  <rect
                    x={x}
                    y={baseY - flaggedH}
                    width={barWidth}
                    height={flaggedH}
                    rx={2}
                    className="fill-red-600/85 dark:fill-red-500/85"
                  />
                )}
              </g>
            );
          })}

          {/* Peak Risk Score Polyline */}
          <polyline
            fill="none"
            className="stroke-blue-600 dark:stroke-blue-400"
            strokeWidth="2"
            strokeLinejoin="round"
            points={linePoints}
          />

          {/* Data points & X-axis labels */}
          {buckets.map((bucket, idx) => {
            const cx = padLeft + idx * stepX + stepX / 2;
            const cy = yForScore(bucket.maxRiskScore);
            const isCritical = bucket.maxRiskScore >= criticalCutoff;
            const isElevated = bucket.maxRiskScore >= reviewCutoff && !isCritical;

            return (
              <g key={`pt-${bucket.hourLabel}`}>
                {bucket.totalCount > 0 && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={hoveredIdx === idx ? 4.5 : isCritical ? 3.5 : 2.5}
                    className={
                      isCritical
                        ? 'fill-red-600 stroke-white dark:stroke-slate-900'
                        : isElevated
                          ? 'fill-amber-500 stroke-white dark:stroke-slate-900'
                          : 'fill-blue-600 dark:fill-blue-400 stroke-white dark:stroke-slate-900'
                    }
                    strokeWidth="1.5"
                  />
                )}

                {idx % 4 === 0 && (
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                  >
                    {bucket.hourLabel}
                  </text>
                )}

                {/* Invisible full-column hover target */}
                <rect
                  x={padLeft + idx * stepX}
                  y={padTop}
                  width={stepX}
                  height={plotHeight}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoveredIdx(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Deterministic single-line inspection readout bar below chart */}
      <div className="mt-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400 min-h-[28px]">
        {hovered ? (
          <>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Window {hovered.hourLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{hovered.totalCount} txns</span>
              <span aria-hidden="true">·</span>
              <span>${hovered.totalVolumeUsd.toLocaleString()}</span>
            </div>
            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="text-red-600 dark:text-red-400 font-medium">
                {hovered.flaggedCount} flagged ({hovered.criticalCount} critical)
              </span>
              <span aria-hidden="true">·</span>
              <span>Peak Score: {hovered.maxRiskScore}/100</span>
            </div>
          </>
        ) : (
          <>
            <span>Hover any hourly column to inspect exact volume, exposure, and peak anomaly score.</span>
            <span className="font-mono tabular-nums">
              Cutoffs: Review ≥ {reviewCutoff} · Critical ≥ {criticalCutoff}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
