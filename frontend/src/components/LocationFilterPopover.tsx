import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getDistrictsByGovernorate,
  getGovernorates,
} from '../services/locationsService';
import { ChevronDownIcon, CloseIcon, PinIcon } from './AppIcons';

type LocationFilterPopoverProps = {
  governorateId?: number;
  governorateName?: string;
  districtId?: number;
  districtName?: string;
  align?: 'start' | 'end';
  onChange: (next: {
    governorateId?: number;
    governorateName?: string;
    districtId?: number;
    districtName?: string;
  }) => void;
};

export function LocationFilterPopover({
  governorateId,
  governorateName,
  districtId,
  districtName,
  align = 'start',
  onChange,
}: LocationFilterPopoverProps) {
  const [open, setOpen] = useState(false);

  const governoratesQuery = useQuery({
    queryKey: ['locations', 'governorates'],
    queryFn: getGovernorates,
    staleTime: 5 * 60 * 1000,
  });

  const districtsQuery = useQuery({
    queryKey: ['locations', 'districts', governorateId],
    queryFn: () => getDistrictsByGovernorate(governorateId as number),
    enabled: Boolean(governorateId),
    staleTime: 5 * 60 * 1000,
  });

  const triggerLabel =
    governorateId && districtName
      ? `${governorateName ?? 'المحافظة'} ← ${districtName}`
      : governorateId
        ? `محافظة ${governorateName ?? ''}`.trim()
        : 'المحافظة ← المديرية';

  return (
    <div className="nataj-filter-wrap">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`nataj-filter-pill-btn${governorateId ? ' is-active' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <PinIcon size={18} />
        <span>{triggerLabel}</span>
        <ChevronDownIcon size={18} />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="اختيار المحافظة والمديرية"
          className={`nataj-filter-popover${align === 'end' ? ' is-align-end' : ''}`}
        >
          <div className="nataj-popover-header">
            <span className="nataj-popover-title">اختيار المحافظة والمديرية</span>
            <button
              type="button"
              aria-label="إغلاق"
              className="nataj-modal-close-btn"
              onClick={() => setOpen(false)}
            >
              <CloseIcon size={16} />
            </button>
          </div>

          <div className="nataj-popover-step">
            <span className="nataj-popover-step-label">1. اختر المحافظة</span>
            <div className="nataj-popover-vertical-list">
              <button
                type="button"
                className={`nataj-choice-chip is-vertical${!governorateId ? ' is-selected' : ''}`}
                onClick={() => {
                  onChange({});
                  setOpen(false);
                }}
              >
                جميع المحافظات
              </button>
              {(governoratesQuery.data ?? []).map((gov) => {
                const selected = governorateId === gov.id;
                return (
                  <button
                    key={gov.id}
                    type="button"
                    className={`nataj-choice-chip is-vertical${selected ? ' is-selected' : ''}`}
                    onClick={() => {
                      onChange({
                        governorateId: gov.id,
                        governorateName: gov.name,
                      });
                    }}
                  >
                    {gov.name}
                  </button>
                );
              })}
            </div>
          </div>

          {governorateId ? (
            <div className="nataj-popover-step nataj-popover-divider-top">
              <span className="nataj-popover-step-label">2. اختر المديرية</span>
              <div className="nataj-popover-vertical-list">
                <button
                  type="button"
                  className={`nataj-choice-chip is-vertical${!districtId ? ' is-selected' : ''}`}
                  onClick={() => {
                    onChange({
                      governorateId,
                      governorateName,
                    });
                    setOpen(false);
                  }}
                >
                  جميع المديريات
                </button>
                {(districtsQuery.data ?? []).map((dist) => {
                  const selected = districtId === dist.id;
                  return (
                    <button
                      key={dist.id}
                      type="button"
                      className={`nataj-choice-chip is-vertical${selected ? ' is-selected' : ''}`}
                      onClick={() => {
                        onChange({
                          governorateId,
                          governorateName,
                          districtId: dist.id,
                          districtName: dist.name,
                        });
                        setOpen(false);
                      }}
                    >
                      {dist.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
