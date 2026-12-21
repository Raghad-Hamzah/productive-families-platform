import { useState } from 'react';
import { CalendarIcon } from './AppIcons';

function getDateDaysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

type AdminDateFilterPopoverProps = {
  fromDate: string;
  toDate: string;
  onChange: (nextFrom: string, nextTo: string) => void;
  variant?: 'white' | 'beige';
  dialogLabel?: string;
};

export function AdminDateFilterPopover({
  fromDate,
  toDate,
  onChange,
  variant = 'white',
  dialogLabel = 'تصفية بالتاريخ',
}: AdminDateFilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const isActive = Boolean(fromDate || toDate);

  const btnClass =
    variant === 'beige'
      ? `nataj-beige-date-btn${isActive ? ' is-active' : ''}`
      : `nataj-white-date-btn${isActive ? ' is-active' : ''}`;

  const label =
    fromDate && toDate
      ? `${fromDate.slice(5)} - ${toDate.slice(5)}`
      : fromDate
        ? `من ${fromDate.slice(5)}`
        : toDate
          ? `إلى ${toDate.slice(5)}`
          : 'من - إلى';

  return (
    <div className="nataj-date-popover-wrap">
      <button
        type="button"
        aria-expanded={open}
        aria-label="من - إلى"
        className={btnClass}
        onClick={() => setOpen((prev) => !prev)}
      >
        <CalendarIcon size={17} />
        <span>{label}</span>
      </button>

      {open ? (
        <div
          className="nataj-date-range-popover"
          role="dialog"
          aria-label={dialogLabel}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.6rem' }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}
              onClick={() => {
                onChange('', '');
                setOpen(false);
              }}
            >
              الكل
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}
              onClick={() => {
                onChange(getDateDaysAgoIso(7), new Date().toISOString().slice(0, 10));
                setOpen(false);
              }}
            >
              آخر أسبوع
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: '0.78rem', padding: '0.25rem 0.6rem' }}
              onClick={() => {
                onChange(getDateDaysAgoIso(30), new Date().toISOString().slice(0, 10));
                setOpen(false);
              }}
            >
              آخر شهر
            </button>
          </div>

          <label className="nataj-field-mini">
            <span>من تاريخ</span>
            <input
              type="date"
              value={fromDate}
              onChange={(event) => onChange(event.target.value, toDate)}
            />
          </label>
          <label className="nataj-field-mini">
            <span>إلى تاريخ</span>
            <input
              type="date"
              value={toDate}
              onChange={(event) => onChange(fromDate, event.target.value)}
            />
          </label>

          <div className="nataj-date-popover-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                onChange('', '');
                setOpen(false);
              }}
            >
              مسح
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setOpen(false)}
            >
              تطبيق
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
