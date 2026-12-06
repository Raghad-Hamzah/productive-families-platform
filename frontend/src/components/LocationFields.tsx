import { useQuery } from '@tanstack/react-query';
import { MapIcon, PinIcon } from './AppIcons';
import { ErrorState } from './ErrorState';
import { LoadingState } from './LoadingState';
import {
  getDistrictsByGovernorate,
  getGovernorates,
} from '../services/locationsService';

type LocationFieldsProps = {
  governorateId: number;
  districtId: number;
  governorateError?: string;
  districtError?: string;
  currentLocationHint?: string;
  disabled?: boolean;
  onGovernorateChange: (nextGovernorateId: number) => void;
  onDistrictChange: (nextDistrictId: number) => void;
};

export function LocationFields({
  governorateId,
  districtId,
  governorateError,
  districtError,
  currentLocationHint,
  disabled = false,
  onGovernorateChange,
  onDistrictChange,
}: LocationFieldsProps) {
  const governoratesQuery = useQuery({
    queryKey: ['locations', 'governorates'],
    queryFn: getGovernorates,
  });

  const districtsQuery = useQuery({
    queryKey: ['locations', 'districts', governorateId],
    queryFn: () => getDistrictsByGovernorate(governorateId),
    enabled: governorateId > 0,
  });

  if (governoratesQuery.isLoading) {
    return <LoadingState label="جارٍ تحميل المحافظات..." />;
  }

  if (governoratesQuery.isError) {
    return (
      <ErrorState
        message="تعذر تحميل قائمة المحافظات."
        onRetry={() => {
          void governoratesQuery.refetch();
        }}
      />
    );
  }

  const governorates = governoratesQuery.data ?? [];
  const districts = districtsQuery.data ?? [];

  return (
    <>
      <div className="form-field">
        <label htmlFor="governorate_id">المحافظة</label>
        <div className="pill-input-wrap">
          <span className="pill-input-icon">
            <PinIcon size={18} />
          </span>
          <select
            id="governorate_id"
            name="governorate_id"
            value={governorateId > 0 ? String(governorateId) : ''}
            disabled={disabled}
            onChange={(event) => {
              const value = Number(event.target.value);
              onGovernorateChange(Number.isFinite(value) ? value : 0);
            }}
          >
            <option value="">اختر المحافظة</option>
            {governorates.map((gov) => (
              <option key={gov.id} value={gov.id}>
                {gov.name}
              </option>
            ))}
          </select>
        </div>
        {governorateError ? (
          <p className="field-error" role="alert">
            {governorateError}
          </p>
        ) : null}
      </div>

      <div className="form-field">
        <label htmlFor="district_id">المديرية</label>
        {districtsQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل المديريات..." />
        ) : districtsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل مديريات المحافظة المختارة."
            onRetry={() => {
              void districtsQuery.refetch();
            }}
          />
        ) : (
          <div className="pill-input-wrap">
            <span className="pill-input-icon">
              <MapIcon size={18} />
            </span>
            <select
              id="district_id"
              name="district_id"
              value={districtId > 0 ? String(districtId) : ''}
              disabled={disabled || governorateId <= 0}
              onChange={(event) => {
                const value = Number(event.target.value);
                onDistrictChange(Number.isFinite(value) ? value : 0);
              }}
            >
              <option value="">
                {governorateId > 0
                  ? 'اختر المديرية'
                  : 'اختر المحافظة أولًا لعرض المديريات'}
              </option>
              {districts.map((district) => (
                <option key={district.id} value={district.id}>
                  {district.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {currentLocationHint && governorateId <= 0 ? (
          <small>{currentLocationHint}</small>
        ) : null}
        {districtError ? (
          <p className="field-error" role="alert">
            {districtError}
          </p>
        ) : null}
      </div>
    </>
  );
}