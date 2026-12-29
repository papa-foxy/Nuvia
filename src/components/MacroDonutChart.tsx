'use client';

import React, { useState } from 'react';
import { Card, ProgressBar, SegmentedControl } from '@/components/ui';

interface MacroDonutChartProps {
  calories: number;
  calorieTarget: number;
  protein: number;
  proteinTarget: number;
  carbs: number;
  carbsTarget: number;
  fat: number;
  fatTarget: number;
  exerciseMinutes?: number;
  exerciseTarget?: number;
}

export function MacroDonutChart({
  calories,
  calorieTarget,
  protein,
  proteinTarget,
  carbs,
  carbsTarget,
  fat,
  fatTarget,
  exerciseMinutes = 0,
  exerciseTarget = 45,
}: MacroDonutChartProps) {
  const [chartMode, setChartMode] = useState<'macros' | 'rings'>('macros');
  const [hoveredMacro, setHoveredMacro] = useState<'protein' | 'carbs' | 'fat' | null>(null);

  // Calories from each macro: 4 cal/g for protein & carbs, 9 cal/g for fat
  const proteinCals = protein * 4;
  const carbsCals = carbs * 4;
  const fatCals = fat * 9;
  const totalMacroCals = Math.max(1, proteinCals + carbsCals + fatCals);

  const proteinPct = Math.round((proteinCals / totalMacroCals) * 100);
  const carbsPct = Math.round((carbsCals / totalMacroCals) * 100);
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  // SVG circular arc calculation for Donut
  const size = 180;
  const strokeWidth = 18;
  const center = size / 2;
  const radius = center - strokeWidth;
  const circumference = 2 * Math.PI * radius;

  // One arc per macro, inset so the round caps leave a small gap between arcs.
  const hasMacros = proteinCals + carbsCals + fatCals > 0;
  const macroRows = [
    { key: 'protein' as const, label: 'Protein', grams: protein, target: proteinTarget, cals: proteinCals, pct: proteinPct, color: 'var(--theme-protein)', dot: 'bg-protein', active: 'bg-protein/15' },
    { key: 'carbs' as const, label: 'Carbs', grams: carbs, target: carbsTarget, cals: carbsCals, pct: carbsPct, color: 'var(--theme-carbs)', dot: 'bg-carbs', active: 'bg-carbs/15' },
    { key: 'fat' as const, label: 'Fat', grams: fat, target: fatTarget, cals: fatCals, pct: fatPct, color: 'var(--theme-fat)', dot: 'bg-fat', active: 'bg-fat/15' },
  ];
  const isSingle = macroRows.filter((m) => m.pct > 0).length === 1;
  const inset = isSingle ? 0 : strokeWidth + 4;
  const arcs = macroRows.map((m, i) => {
    const length = (m.pct / 100) * circumference;
    const start = macroRows.slice(0, i).reduce((sum, p) => sum + (p.pct / 100) * circumference, 0);
    // A sliver too short for two caps becomes a dot in the middle of its share.
    const dash = Math.max(0.01, length - inset);
    return { ...m, dash, offset: -(start + (length - dash) / 2) };
  });

  // Concentric Rings calculation (Apple Watch style)
  const ring1Radius = 80; // Calories
  const ring2Radius = 64; // Protein
  const ring3Radius = 48; // Exercise
  const ringWidth = 12;

  const calCompletion = Math.min(1.5, calories / Math.max(1, calorieTarget));
  const proteinCompletion = Math.min(1.5, protein / Math.max(1, proteinTarget));
  const exCompletion = Math.min(1.5, exerciseMinutes / Math.max(1, exerciseTarget));

  const ring1Circumference = 2 * Math.PI * ring1Radius;
  const ring2Circumference = 2 * Math.PI * ring2Radius;
  const ring3Circumference = 2 * Math.PI * ring3Radius;

  const rings = [
    { key: 'calories', label: 'Calories', detail: `${calories.toLocaleString()} / ${calorieTarget.toLocaleString()} kcal`, value: calCompletion, radius: ring1Radius, length: ring1Circumference, color: 'var(--theme-calories)', dot: 'bg-calories', tint: 'bg-calories/15', ink: 'text-calories-ink' },
    { key: 'protein', label: 'Protein', detail: `${protein} / ${proteinTarget} g`, value: proteinCompletion, radius: ring2Radius, length: ring2Circumference, color: 'var(--theme-protein)', dot: 'bg-protein', tint: 'bg-protein/15', ink: 'text-protein-ink' },
    { key: 'exercise', label: 'Exercise', detail: `${exerciseMinutes} / ${exerciseTarget} min`, value: exCompletion, radius: ring3Radius, length: ring3Circumference, color: 'var(--theme-activity)', dot: 'bg-activity', tint: 'bg-activity/15', ink: 'text-activity-ink' },
  ];

  return (
    <Card className="p-4">
      {/* Header & Mode Switch */}
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-fg min-w-0">
          {chartMode === 'macros' ? 'Macro split' : 'Goal rings'}
        </h3>
        <SegmentedControl
          ariaLabel="Chart type"
          className="w-[152px] shrink-0"
          options={[
            { value: 'macros', label: 'Macros' },
            { value: 'rings', label: 'Rings' },
          ]}
          value={chartMode}
          onChange={setChartMode}
        />
      </div>

      {/* Chart */}
      <div className="relative mt-4 mx-auto flex items-center justify-center" style={{ width: size, height: size }}>
        {chartMode === 'macros' ? (
          <svg
            width={size}
            height={size}
            className="-rotate-90"
            role="img"
            aria-label={
              hasMacros
                ? `Calories by macro: ${macroRows.map((m) => `${m.label} ${m.pct}%`).join(', ')}`
                : 'No macros logged'
            }
          >
            {/* Track: only when there is nothing to show */}
            {!hasMacros && (
              <circle cx={center} cy={center} r={radius} fill="none" stroke="var(--theme-elevated)" strokeWidth={strokeWidth} />
            )}
            {hasMacros &&
              arcs
                .filter((a) => a.pct > 0)
                .map((a) => (
                  <circle
                    key={a.key}
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke={a.color}
                    strokeWidth={hoveredMacro === a.key ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={`${a.dash} ${circumference}`}
                    strokeDashoffset={a.offset}
                    strokeLinecap="round"
                    className="transition-all duration-300 cursor-pointer"
                    onMouseEnter={() => setHoveredMacro(a.key)}
                    onMouseLeave={() => setHoveredMacro(null)}
                  />
                ))}
          </svg>
        ) : (
          <svg
            width={size}
            height={size}
            className="-rotate-90"
            role="img"
            aria-label={`Daily goals: ${rings.map((r) => `${r.label} ${Math.round(r.value * 100)}%`).join(', ')}`}
          >
            {rings.map((r) => (
              <React.Fragment key={r.key}>
                <circle cx={center} cy={center} r={r.radius} fill="none" stroke={r.color} strokeOpacity={0.2} strokeWidth={ringWidth} />
                {r.value > 0 && (
                  <circle
                    cx={center}
                    cy={center}
                    r={r.radius}
                    fill="none"
                    stroke={r.color}
                    strokeWidth={ringWidth}
                    strokeDasharray={r.length}
                    strokeDashoffset={r.length * (1 - Math.min(1, r.value))}
                    strokeLinecap="round"
                    className="transition-[stroke-dashoffset] duration-700"
                  />
                )}
              </React.Fragment>
            ))}
          </svg>
        )}

        {/* Center */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          {chartMode === 'macros' ? (
            <>
              <span className="text-[28px] font-extrabold tracking-tight text-fg leading-none tabular-nums">
                {calories.toLocaleString()}
              </span>
              <span className="mt-1 text-xs font-semibold text-muted">kcal eaten</span>
            </>
          ) : (
            <>
              <span className="text-xl font-extrabold tracking-tight text-fg leading-none tabular-nums">
                {Math.round(calCompletion * 100)}%
              </span>
              <span className="mt-1 text-[11px] font-semibold text-muted">kcal goal</span>
            </>
          )}
        </div>
      </div>

      {/* Legend */}
      {chartMode === 'macros' ? (
        <div className="mt-4 -mx-2 space-y-1">
          {macroRows.map((m) => (
            <div
              key={m.key}
              onMouseEnter={() => setHoveredMacro(m.key)}
              onMouseLeave={() => setHoveredMacro(null)}
              className={`px-2 py-2 rounded-2xl transition-colors ${hoveredMacro === m.key ? m.active : ''}`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <span className={`w-2.5 h-2.5 rounded-full ${m.dot}`} aria-hidden="true" />
                  {m.label}
                </span>
                <span className="text-xs text-muted tabular-nums">
                  <span className="text-sm font-bold text-fg">{m.grams}</span> / {m.target} g
                </span>
              </div>
              <ProgressBar value={m.grams} max={m.target} tone={m.key} label={m.label} className="mt-2" />
              <p className="mt-1.5 text-[11px] text-subtle tabular-nums">
                {hasMacros ? `${m.pct}% of macro calories · ${Math.round(m.cals)} kcal` : 'Nothing logged yet'}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {rings.map((r) => (
            <div key={r.key} className={`px-3 py-2.5 rounded-2xl flex items-center justify-between gap-3 ${r.tint}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${r.dot}`} aria-hidden="true" />
                <div className="min-w-0">
                  <span className="block text-sm font-semibold text-fg">{r.label}</span>
                  <span className="block text-xs text-muted tabular-nums">{r.detail}</span>
                </div>
              </div>
              <span className={`text-sm font-bold tabular-nums shrink-0 ${r.ink}`}>{Math.round(r.value * 100)}%</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
