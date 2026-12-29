import { useState } from 'react';
import type {
  AnalyticsBarDatum,
  AnalyticsHeatmapCell,
  AnalyticsMultiSeriesPoint,
  AnalyticsRecommendation,
  AnalyticsSeriesPoint,
} from '../services/analyticsService';

const CHART_COLORS = [
  '#3e6b36',
  '#6b8f4e',
  '#c99e58',
  '#4e7d73',
  '#a95c42',
  '#7c6a53',
];

export function LineAreaChart({
  title,
  data,
  primaryLabel = 'الإجمالي',
  secondaryLabel,
  emptyMessage = 'لا توجد بيانات زمنية كافية للعرض بعد.',
}: {
  title: string;
  data: AnalyticsSeriesPoint[];
  primaryLabel?: string;
  secondaryLabel?: string;
  emptyMessage?: string;
}) {
  const hasSecondary =
    Boolean(secondaryLabel) && data.some((d) => typeof d.secondaryValue === 'number');
  const maxVal = Math.max(
    ...data.flatMap((d) => [d.value, d.secondaryValue ?? 0]),
    1,
  );
  const width = 520;
  const height = 210;
  const padX = 42;
  const padTop = 22;
  const padBottom = 34;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const toCoords = (vals: number[]) =>
    vals.map((v, idx) => {
      const x =
        vals.length === 1
          ? padX + plotW / 2
          : padX + (idx / (vals.length - 1)) * plotW;
      const y = padTop + plotH - (Math.max(0, v) / maxVal) * plotH;
      return { x, y, v };
    });

  const primaryPts = toCoords(data.map((d) => d.value));
  const secondaryPts = hasSecondary
    ? toCoords(data.map((d) => d.secondaryValue ?? 0))
    : [];

  const linePath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const areaPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    const base = padTop + plotH;
    return `${linePath(pts)} L ${pts[pts.length - 1].x.toFixed(1)} ${base} L ${pts[0].x.toFixed(1)} ${base} Z`;
  };

  return (
    <article className="nataj-chart-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        <div style={{ display: 'flex', gap: '0.85rem', fontSize: '0.8rem', color: '#4b5046' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <span className="nataj-legend-dot" style={{ backgroundColor: '#3e6b36' }} />
            {primaryLabel}
          </span>
          {hasSecondary && secondaryLabel ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span className="nataj-legend-dot" style={{ backgroundColor: '#c99e58' }} />
              {secondaryLabel}
            </span>
          ) : null}
        </div>
      </div>

      {data.length === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <svg
          className="nataj-svg-bar-chart"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={title}
        >
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + plotH - ratio * plotH;
            return (
              <g key={ratio}>
                <line
                  x1={padX}
                  x2={width - padX}
                  y1={y}
                  y2={y}
                  stroke="#ebe5d8"
                  strokeDasharray="4 4"
                />
                <text
                  x={padX - 6}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#6e7469"
                >
                  {Math.round(maxVal * ratio)}
                </text>
              </g>
            );
          })}

          <path d={areaPath(primaryPts)} fill="rgba(62, 107, 54, 0.14)" />
          <path
            d={linePath(primaryPts)}
            fill="none"
            stroke="#3e6b36"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />

          {hasSecondary ? (
            <>
              <path d={areaPath(secondaryPts)} fill="rgba(201, 158, 88, 0.12)" />
              <path
                d={linePath(secondaryPts)}
                fill="none"
                stroke="#c99e58"
                strokeWidth="2.4"
                strokeDasharray="5 3"
              />
            </>
          ) : null}

          {primaryPts.map((pt, idx) => (
            <g key={data[idx].label}>
              <circle cx={pt.x} cy={pt.y} r="4.2" fill="#3e6b36" stroke="#ffffff" strokeWidth="1.5">
                <title>{`${data[idx].label}: ${pt.v}`}</title>
              </circle>
              <text
                x={pt.x}
                y={height - 10}
                textAnchor="middle"
                fontSize="11"
                fill="#4b5046"
              >
                {data[idx].label}
              </text>
            </g>
          ))}

          {secondaryPts.map((pt, idx) => (
            <circle
              key={`sec-${data[idx].label}`}
              cx={pt.x}
              cy={pt.y}
              r="3.8"
              fill="#c99e58"
              stroke="#ffffff"
              strokeWidth="1.5"
            >
              <title>{`${data[idx].label}: ${pt.v}`}</title>
            </circle>
          ))}
        </svg>
      )}
    </article>
  );
}

export function HorizontalBarChart({
  title,
  data,
  unitLabel = '',
  emptyMessage = 'لا توجد بيانات كافية للرسم البياني بعد.',
}: {
  title: string;
  data: AnalyticsBarDatum[];
  unitLabel?: string;
  emptyMessage?: string;
}) {
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  return (
    <article className="nataj-chart-card">
      <h3>{title}</h3>
      {data.length === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <svg
          className="nataj-svg-bar-chart"
          viewBox={`0 0 560 ${Math.max(data.length * 46 + 16, 80)}`}
          role="img"
          aria-label={title}
        >
          {data.map((item, idx) => {
            const y = idx * 46 + 12;
            const barMaxWidth = 250;
            const barWidth = Math.max(8, Math.round((item.value / maxVal) * barMaxWidth));
            const color = CHART_COLORS[idx % CHART_COLORS.length];
            const displayLabel =
              item.label.length > 20 ? `${item.label.slice(0, 20)}…` : item.label;

            return (
              <g key={`${item.label}-${idx}`} transform={`translate(0, ${y})`}>
                <text
                  x="550"
                  y="16"
                  direction="rtl"
                  textAnchor="start"
                  dominantBaseline="middle"
                  className="nataj-svg-bar-label"
                >
                  {displayLabel}
                </text>
                <rect
                  x="110"
                  y="5"
                  width={barMaxWidth}
                  height="20"
                  rx="10"
                  fill="#f2ede3"
                />
                <rect
                  x={110 + (barMaxWidth - barWidth)}
                  y="5"
                  width={barWidth}
                  height="20"
                  rx="10"
                  fill={color}
                />
                <text
                  x="98"
                  y="16"
                  direction="rtl"
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="nataj-svg-bar-value"
                >
                  {item.value} {unitLabel}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </article>
  );
}

export function RankedBarChart({
  title,
  data,
  unitLabel = '',
  emptyMessage = 'لا توجد بيانات ترتيب متاحة بعد.',
}: {
  title: string;
  data: AnalyticsBarDatum[];
  unitLabel?: string;
  emptyMessage?: string;
}) {
  const sorted = [...data].sort((a, b) => b.value - a.value).slice(0, 8);
  const maxVal = Math.max(...sorted.map((d) => d.value), 1);
  const rankBadgeColor = (idx: number) =>
    idx === 0 ? '#c99e58' : idx === 1 ? '#7d8a7a' : idx === 2 ? '#a9744f' : '#d8d1c2';

  return (
    <article className="nataj-chart-card">
      <h3>{title}</h3>
      {sorted.length === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {sorted.map((item, idx) => {
            const pct = Math.max(6, Math.round((item.value / maxVal) * 100));
            return (
              <div
                key={`${item.label}-${idx}`}
                style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}
              >
                <span
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    backgroundColor: rankBadgeColor(idx),
                    color: idx < 3 ? '#ffffff' : '#3a4235',
                    flexShrink: 0,
                  }}
                >
                  {idx + 1}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.86rem',
                      marginBottom: '0.2rem',
                    }}
                  >
                    <strong style={{ color: '#2f4329' }}>{item.label}</strong>
                    <span style={{ color: '#5b6157', fontWeight: 700 }}>
                      {item.value} {unitLabel}
                    </span>
                  </div>
                  <div
                    style={{
                      height: '10px',
                      borderRadius: '999px',
                      backgroundColor: '#f2ede3',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        borderRadius: '999px',
                        backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export function StackedBarChart({
  title,
  data,
  seriesLabels,
  emptyMessage = 'لا توجد بيانات متراكمة للعرض بعد.',
}: {
  title: string;
  data: AnalyticsMultiSeriesPoint[];
  seriesLabels: string[];
  emptyMessage?: string;
}) {
  const maxSum = Math.max(
    ...data.map((row) => row.values.reduce((s, v) => s + Math.max(0, v), 0)),
    1,
  );

  return (
    <article className="nataj-chart-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.78rem', color: '#4b5046' }}>
          {seriesLabels.map((lbl, idx) => (
            <span key={lbl} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span className="nataj-legend-dot" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
              {lbl}
            </span>
          ))}
        </div>
      </div>

      {data.length === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', marginTop: '0.5rem' }}>
          {data.map((row) => {
            const rowSum = row.values.reduce((s, v) => s + Math.max(0, v), 0);
            return (
              <div key={row.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.2rem' }}>
                  <strong style={{ color: '#2f4329' }}>{row.label}</strong>
                  <span style={{ color: '#5b6157' }}>{rowSum}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    height: '16px',
                    borderRadius: '999px',
                    backgroundColor: '#f2ede3',
                    overflow: 'hidden',
                  }}
                >
                  {row.values.map((val, idx) => {
                    const widthPct = (Math.max(0, val) / maxSum) * 100;
                    if (widthPct <= 0) return null;
                    return (
                      <div
                        key={`${row.label}-${idx}`}
                        title={`${seriesLabels[idx] ?? ''}: ${val}`}
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export function GroupedBarChart({
  title,
  data,
  seriesLabels,
  emptyMessage = 'لا توجد بيانات مقارنة للعرض بعد.',
}: {
  title: string;
  data: AnalyticsMultiSeriesPoint[];
  seriesLabels: string[];
  emptyMessage?: string;
}) {
  const maxVal = Math.max(
    ...data.flatMap((row) => row.values.map((v) => Math.max(0, v))),
    1,
  );
  const width = 520;
  const height = 215;
  const padX = 36;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const groupW = data.length > 0 ? plotW / data.length : plotW;

  return (
    <article className="nataj-chart-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.78rem', color: '#4b5046' }}>
          {seriesLabels.map((lbl, idx) => (
            <span key={lbl} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span className="nataj-legend-dot" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }} />
              {lbl}
            </span>
          ))}
        </div>
      </div>

      {data.length === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <svg
          className="nataj-svg-bar-chart"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={title}
        >
          {[0, 0.5, 1].map((r) => {
            const y = padTop + plotH - r * plotH;
            return (
              <line
                key={r}
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="#ebe5d8"
                strokeDasharray="4 4"
              />
            );
          })}

          {data.map((row, gIdx) => {
            const barsCount = Math.max(1, row.values.length);
            const innerW = Math.min(groupW * 0.72, 76);
            const barW = Math.max(10, innerW / barsCount - 4);
            const startX = padX + gIdx * groupW + (groupW - innerW) / 2;

            return (
              <g key={row.label}>
                {row.values.map((val, sIdx) => {
                  const barH = Math.max(4, (Math.max(0, val) / maxVal) * plotH);
                  const x = startX + sIdx * (barW + 4);
                  const y = padTop + plotH - barH;
                  return (
                    <rect
                      key={`${row.label}-${sIdx}`}
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx="4"
                      fill={CHART_COLORS[sIdx % CHART_COLORS.length]}
                    >
                      <title>{`${row.label} — ${seriesLabels[sIdx] ?? ''}: ${val}`}</title>
                    </rect>
                  );
                })}
                <text
                  x={padX + gIdx * groupW + groupW / 2}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#4b5046"
                >
                  {row.label.length > 14 ? `${row.label.slice(0, 14)}…` : row.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </article>
  );
}

export function ActivityHeatmapChart({
  title,
  cells,
  emptyMessage = 'لا توجد بيانات لأوقات الذروة بعد.',
}: {
  title: string;
  cells: AnalyticsHeatmapCell[];
  emptyMessage?: string;
}) {
  const days = Array.from(new Set(cells.map((c) => c.day)));
  const slots = Array.from(new Set(cells.map((c) => c.slot)));
  const maxVal = Math.max(...cells.map((c) => c.value), 1);

  const lookup = new Map<string, number>();
  for (const c of cells) {
    lookup.set(`${c.day}|${c.slot}`, c.value);
  }

  function cellBg(val: number): string {
    if (val <= 0) return '#f5f1e8';
    const ratio = val / maxVal;
    if (ratio < 0.3) return '#dcead4';
    if (ratio < 0.6) return '#9fc28d';
    if (ratio < 0.85) return '#5f8f4d';
    return '#2f5a27';
  }

  return (
    <article className="nataj-chart-card">
      <h3>{title}</h3>
      {cells.length === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table
            aria-label={title}
            style={{
              width: '100%',
              borderCollapse: 'separate',
              borderSpacing: '5px',
              fontSize: '0.82rem',
            }}
          >
            <thead>
              <tr>
                <th style={{ textAlign: 'right', color: '#5b6157' }}>اليوم / الفترة</th>
                {slots.map((slot) => (
                  <th key={slot} style={{ textAlign: 'center', color: '#4b5046' }}>
                    {slot}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day}>
                  <td style={{ fontWeight: 700, color: '#2f4329', whiteSpace: 'nowrap' }}>
                    {day}
                  </td>
                  {slots.map((slot) => {
                    const val = lookup.get(`${day}|${slot}`) ?? 0;
                    const ratio = val / maxVal;
                    return (
                      <td
                        key={`${day}-${slot}`}
                        title={`${day} (${slot}): ${val}`}
                        style={{
                          textAlign: 'center',
                          padding: '0.45rem 0.35rem',
                          borderRadius: '8px',
                          backgroundColor: cellBg(val),
                          color: ratio >= 0.6 ? '#ffffff' : '#2f4329',
                          fontWeight: 700,
                        }}
                      >
                        {val}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

const YEMEN_GOV_COORDS: Array<{
  keys: string[];
  label: string;
  x: number;
  y: number;
}> = [
  { keys: ['صنعاء', 'أمانة العاصمة'], label: 'صنعاء', x: 148, y: 120 },
  { keys: ['إب', 'اب'], label: 'إب', x: 145, y: 162 },
  { keys: ['تعز'], label: 'تعز', x: 132, y: 192 },
  { keys: ['عدن'], label: 'عدن', x: 175, y: 222 },
  { keys: ['الحديدة', 'الحديده'], label: 'الحديدة', x: 96, y: 145 },
  { keys: ['ذمار'], label: 'ذمار', x: 152, y: 142 },
  { keys: ['حضرموت'], label: 'حضرموت', x: 325, y: 130 },
  { keys: ['مأرب', 'مارب'], label: 'مأرب', x: 208, y: 112 },
  { keys: ['شبوة', 'شبوه'], label: 'شبوة', x: 252, y: 168 },
  { keys: ['لحج'], label: 'لحج', x: 168, y: 204 },
  { keys: ['أبين', 'ابين'], label: 'أبين', x: 205, y: 205 },
  { keys: ['البيضاء'], label: 'البيضاء', x: 192, y: 166 },
  { keys: ['عمران'], label: 'عمران', x: 136, y: 96 },
  { keys: ['حجة', 'حجه'], label: 'حجة', x: 108, y: 98 },
  { keys: ['صعدة', 'صعده'], label: 'صعدة', x: 130, y: 66 },
  { keys: ['المهرة', 'المهره'], label: 'المهرة', x: 428, y: 122 },
];

export function GovernorateGeoMapChart({
  title,
  data,
  unitLabel = 'متجر',
  emptyMessage = 'لا توجد بيانات توزيع جغرافي بالمحافظات بعد.',
}: {
  title: string;
  data: AnalyticsBarDatum[];
  unitLabel?: string;
  emptyMessage?: string;
}) {
  const [activeGov, setActiveGov] = useState<string | null>(null);
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  const matched = YEMEN_GOV_COORDS.map((pin) => {
    const found = data.find((d) =>
      pin.keys.some((k) => d.label.includes(k)),
    );
    return {
      ...pin,
      value: found?.value ?? 0,
      displayName: found?.label ?? pin.label,
    };
  });

  const activeEntry = matched.find((m) => m.displayName === activeGov);

  return (
    <article className="nataj-chart-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        {activeEntry ? (
          <span className="status-badge active">
            {activeEntry.displayName}: {activeEntry.value} {unitLabel}
          </span>
        ) : null}
      </div>

      {data.length === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <svg
          className="nataj-svg-bar-chart"
          viewBox="0 0 500 265"
          role="img"
          aria-label={title}
        >
          {/* خريطة مبسطة لحدود اليمن */}
          <path
            d="M 88 70 L 165 55 L 285 68 L 465 86 L 452 162 L 352 182 L 240 218 L 160 232 L 106 206 L 78 140 Z"
            fill="#f4efe3"
            stroke="#c6d2bd"
            strokeWidth="2"
          />
          {matched.map((pin) => {
            const hasStores = pin.value > 0;
            const r = hasStores
              ? Math.min(20, 7 + Math.round((pin.value / maxVal) * 13))
              : 4.5;
            const isSelected = activeGov === pin.displayName;
            return (
              <g
                key={pin.label}
                style={{ cursor: 'pointer' }}
                onClick={() => setActiveGov(pin.displayName)}
              >
                <circle
                  cx={pin.x}
                  cy={pin.y}
                  r={r}
                  fill={hasStores ? '#3e6b36' : '#c8c3b6'}
                  fillOpacity={hasStores ? 0.85 : 0.6}
                  stroke={isSelected ? '#c99e58' : '#ffffff'}
                  strokeWidth={isSelected ? '3' : '1.5'}
                >
                  <title>{`${pin.displayName}: ${pin.value} ${unitLabel}`}</title>
                </circle>
                {hasStores ? (
                  <text
                    x={pin.x}
                    y={pin.y + 4}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="800"
                    fill="#ffffff"
                  >
                    {pin.value}
                  </text>
                ) : null}
                <text
                  x={pin.x}
                  y={pin.y + r + 12}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#3a4235"
                  fontWeight={hasStores ? '700' : '500'}
                >
                  {pin.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </article>
  );
}

export function DonutDistributionChart({
  title,
  data,
  emptyMessage = 'لا توجد بيانات توزيع متاحة بعد.',
}: {
  title: string;
  data: AnalyticsBarDatum[];
  emptyMessage?: string;
}) {
  const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  const slices = data.reduce<
    Array<AnalyticsBarDatum & { color: string; dash: number; offset: number }>
  >((acc, item, idx) => {
    const val = Math.max(0, item.value);
    const ratio = total > 0 ? val / total : 0;
    const dash = ratio * circumference;
    const prevSum = acc.reduce((s, entry) => s + entry.dash, 0);
    acc.push({
      ...item,
      color: CHART_COLORS[idx % CHART_COLORS.length],
      dash,
      offset: prevSum,
    });
    return acc;
  }, []);

  return (
    <article className="nataj-chart-card">
      <h3>{title}</h3>
      {data.length === 0 || total === 0 ? (
        <p className="nataj-chart-empty">{emptyMessage}</p>
      ) : (
        <div className="nataj-donut-layout">
          <svg
            width="160"
            height="160"
            viewBox="0 0 160 160"
            role="img"
            aria-label={title}
            className="nataj-donut-svg"
          >
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke="#efeae0"
              strokeWidth="20"
            />
            {slices.map((slice, idx) => (
              <circle
                key={`${slice.label}-${idx}`}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth="20"
                strokeDasharray={`${slice.dash} ${circumference - slice.dash}`}
                strokeDashoffset={-slice.offset}
                transform="rotate(-90 80 80)"
              />
            ))}
            <text x="80" y="74" textAnchor="middle" dominantBaseline="middle" className="nataj-donut-total">
              {total}
            </text>
            <text x="80" y="96" textAnchor="middle" dominantBaseline="middle" className="nataj-donut-sub">
              الإجمالي
            </text>
          </svg>

          <ul className="nataj-donut-legend">
            {slices.map((slice, idx) => (
              <li key={`${slice.label}-${idx}`}>
                <span
                  className="nataj-legend-dot"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="nataj-legend-name">{slice.label}</span>
                <strong>{slice.value}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

const PRIORITY_META: Record<
  AnalyticsRecommendation['priority'],
  { label: string; className: string; icon: string }
> = {
  high: { label: 'أولوية عالية', className: 'is-high', icon: '🔔' },
  medium: { label: 'توصية مهمة', className: 'is-medium', icon: '💡' },
  low: { label: 'فرصة تحسين', className: 'is-low', icon: '✨' },
};

export function AiRecommendationsList({
  title = 'التوصيات الذكية',
  summary,
  recommendations,
}: {
  title?: string;
  summary?: string;
  recommendations: AnalyticsRecommendation[];
}) {
  return (
    <section className="nataj-ai-recs-section" aria-label={title}>
      <div className="nataj-ai-recs-head">
        <h2>🔔 {title}</h2>
        {summary ? (
          <p style={{ margin: '0.25rem 0 0', color: '#4b5046', fontSize: '0.88rem' }}>
            {summary}
          </p>
        ) : null}
      </div>

      {recommendations.length === 0 ? (
        <p className="nataj-chart-empty">
          لا توجد توصيات إضافية حاليًا — أداء ممتاز ومستقر!
        </p>
      ) : (
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          {recommendations.map((rec, idx) => {
            const meta = PRIORITY_META[rec.priority] ?? PRIORITY_META.medium;
            const brief = (rec.description || rec.reason || '').trim();
            return (
              <li
                key={rec.id ?? idx}
                className={`nataj-ai-rec-card ${meta.className}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.72rem 0.95rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '50%',
                      backgroundColor: '#f3f7ef',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1rem',
                      flexShrink: 0,
                    }}
                  >
                    {meta.icon}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <strong
                      style={{
                        display: 'block',
                        color: '#2f4329',
                        fontSize: '0.92rem',
                        marginBottom: brief ? '0.12rem' : 0,
                      }}
                    >
                      {rec.title}
                    </strong>
                    {brief ? (
                      <p
                        style={{
                          margin: 0,
                          color: '#555d52',
                          fontSize: '0.83rem',
                          lineHeight: 1.45,
                        }}
                      >
                        {brief}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span
                  className={`nataj-priority-pill ${meta.className}`}
                  style={{ flexShrink: 0 }}
                >
                  {meta.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
