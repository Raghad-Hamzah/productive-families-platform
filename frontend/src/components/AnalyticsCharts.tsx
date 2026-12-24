import type {
  AnalyticsBarDatum,
  AnalyticsRecommendation,
} from '../services/analyticsService';

const CHART_COLORS = [
  '#3e6b36',
  '#6b8f4e',
  '#c99e58',
  '#4e7d73',
  '#a95c42',
  '#7c6a53',
];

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
          viewBox={`0 0 520 ${Math.max(data.length * 44 + 16, 80)}`}
          role="img"
          aria-label={title}
        >
          {data.map((item, idx) => {
            const y = idx * 44 + 12;
            const barMaxWidth = 270;
            const barWidth = Math.max(8, Math.round((item.value / maxVal) * barMaxWidth));
            const color = CHART_COLORS[idx % CHART_COLORS.length];
            const displayLabel =
              item.label.length > 22 ? `${item.label.slice(0, 22)}…` : item.label;

            return (
              <g key={`${item.label}-${idx}`} transform={`translate(0, ${y})`}>
                <text
                  x="510"
                  y="18"
                  textAnchor="end"
                  className="nataj-svg-bar-label"
                >
                  {displayLabel}
                </text>
                <rect
                  x="85"
                  y="4"
                  width={barMaxWidth}
                  height="20"
                  rx="10"
                  fill="#f2ede3"
                />
                <rect
                  x={85 + (barMaxWidth - barWidth)}
                  y="4"
                  width={barWidth}
                  height="20"
                  rx="10"
                  fill={color}
                />
                <text
                  x="76"
                  y="19"
                  textAnchor="end"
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
            <text x="80" y="76" textAnchor="middle" className="nataj-donut-total">
              {total}
            </text>
            <text x="80" y="96" textAnchor="middle" className="nataj-donut-sub">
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
  { label: string; className: string }
> = {
  high: { label: 'أولوية عالية', className: 'is-high' },
  medium: { label: 'أولوية متوسطة', className: 'is-medium' },
  low: { label: 'فرصة تحسين', className: 'is-low' },
};

export function AiRecommendationsList({
  title = 'التوصيات الذكية بالذكاء الاصطناعي',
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
        <h2>✨ {title}</h2>
        {summary ? (
          <p style={{ margin: '0.35rem 0 0', color: '#4b5046', fontSize: '0.92rem', lineHeight: 1.6 }}>
            {summary}
          </p>
        ) : null}
      </div>

      {recommendations.length === 0 ? (
        <p className="nataj-chart-empty">
          لا توجد توصيات إضافية حاليًا — أداء ممتاز ومستقر!
        </p>
      ) : (
        <div className="nataj-ai-recs-grid">
          {recommendations.map((rec, idx) => {
            const meta = PRIORITY_META[rec.priority] ?? PRIORITY_META.medium;
            return (
              <article
                key={rec.id ?? idx}
                className={`nataj-ai-rec-card ${meta.className}`}
              >
                <div className="nataj-ai-rec-top">
                  <strong>{rec.title}</strong>
                  <span className={`nataj-priority-pill ${meta.className}`}>
                    {meta.label}
                  </span>
                </div>
                {rec.description ? <p>{rec.description}</p> : null}
                {rec.reason ? (
                  <p style={{ fontSize: '0.82rem', color: '#5f665b' }}>
                    <strong>السبب:</strong> {rec.reason}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
