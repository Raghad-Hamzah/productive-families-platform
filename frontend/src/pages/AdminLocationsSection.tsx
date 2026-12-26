import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import { CloseIcon, PinIcon, SearchIcon } from '../components/AppIcons';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import {
  createAdminDistrict,
  createAdminGovernorate,
  listAdminDistricts,
  listAdminGovernorates,
  updateAdminDistrict,
  updateAdminGovernorate,
  type AdminDistrictItem,
  type AdminGovernorateItem,
} from '../services/adminService';
import { extractSubmissionError } from '../utils/formErrors';

export function AdminLocationsSection({
  onBanner,
}: {
  onBanner: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [govSearch, setGovSearch] = useState('');
  const [selectedGovFilter, setSelectedGovFilter] = useState<number>(0);

  const [govModal, setGovModal] = useState<{
    mode: 'add' | 'edit';
    item?: AdminGovernorateItem;
  } | null>(null);
  const [govName, setGovName] = useState('');
  const [govActive, setGovActive] = useState(true);
  const [govError, setGovError] = useState<string | null>(null);

  const [distModal, setDistModal] = useState<{
    mode: 'add' | 'edit';
    item?: AdminDistrictItem;
  } | null>(null);
  const [distName, setDistName] = useState('');
  const [distGovId, setDistGovId] = useState<number>(0);
  const [distActive, setDistActive] = useState(true);
  const [distError, setDistError] = useState<string | null>(null);

  const [confirmToggle, setConfirmToggle] = useState<
    | { kind: 'gov'; item: AdminGovernorateItem }
    | { kind: 'dist'; item: AdminDistrictItem }
    | null
  >(null);

  const govsQuery = useQuery({
    queryKey: ['admin', 'governorates'],
    queryFn: listAdminGovernorates,
  });

  const distsQuery = useQuery({
    queryKey: ['admin', 'districts', selectedGovFilter],
    queryFn: () =>
      listAdminDistricts(selectedGovFilter > 0 ? selectedGovFilter : undefined),
  });

  async function invalidateAllLocations() {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'governorates'] });
    await queryClient.invalidateQueries({ queryKey: ['admin', 'districts'] });
    await queryClient.invalidateQueries({ queryKey: ['locations'] });
  }

  const saveGovMutation = useMutation({
    mutationFn: async () => {
      if (govModal?.mode === 'edit' && govModal.item) {
        return updateAdminGovernorate(govModal.item.id, {
          name: govName.trim(),
          is_active: govActive,
        });
      }
      return createAdminGovernorate({
        name: govName.trim(),
        is_active: govActive,
      });
    },
    onSuccess: async () => {
      await invalidateAllLocations();
      onBanner('تم حفظ بيانات المحافظة بنجاح.');
      setGovModal(null);
      setGovError(null);
    },
    onError: (err) => {
      setGovError(
        extractSubmissionError(err, 'تعذر حفظ المحافظة حاليًا.').message,
      );
    },
  });

  const saveDistMutation = useMutation({
    mutationFn: async () => {
      if (distModal?.mode === 'edit' && distModal.item) {
        return updateAdminDistrict(distModal.item.id, {
          governorate_id: distGovId,
          name: distName.trim(),
          is_active: distActive,
        });
      }
      return createAdminDistrict({
        governorate_id: distGovId,
        name: distName.trim(),
        is_active: distActive,
      });
    },
    onSuccess: async () => {
      await invalidateAllLocations();
      onBanner('تم حفظ بيانات المديرية بنجاح.');
      setDistModal(null);
      setDistError(null);
    },
    onError: (err) => {
      setDistError(
        extractSubmissionError(err, 'تعذر حفظ المديرية حاليًا.').message,
      );
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async () => {
      if (!confirmToggle) return;
      if (confirmToggle.kind === 'gov') {
        await updateAdminGovernorate(confirmToggle.item.id, {
          is_active: !confirmToggle.item.is_active,
        });
      } else {
        await updateAdminDistrict(confirmToggle.item.id, {
          is_active: !confirmToggle.item.is_active,
        });
      }
    },
    onSuccess: async () => {
      await invalidateAllLocations();
      onBanner('تم تحديث الحالة بنجاح.');
      setConfirmToggle(null);
    },
  });

  const govs = govsQuery.data ?? [];
  const filteredGovs = govs.filter((g) =>
    govSearch.trim()
      ? g.name.toLowerCase().includes(govSearch.trim().toLowerCase())
      : true,
  );
  const dists = distsQuery.data ?? [];

  function handleSaveGov(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!govName.trim()) {
      setGovError('يرجى إدخال اسم المحافظة.');
      return;
    }
    saveGovMutation.mutate();
  }

  function handleSaveDist(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (distGovId <= 0) {
      setDistError('يرجى اختيار المحافظة.');
      return;
    }
    if (!distName.trim()) {
      setDistError('يرجى إدخال اسم المديرية.');
      return;
    }
    saveDistMutation.mutate();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem' }}>
      {/* Governorates Section */}
      <section className="nataj-table-card" aria-label="إدارة المحافظات">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '1rem 1.25rem 0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <PinIcon size={20} />
            <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#2f4329' }}>
              المحافظات ({govs.length})
            </h2>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="nataj-beige-search-pill">
              <SearchIcon size={16} />
              <input
                type="search"
                aria-label="ابحث في المحافظات"
                placeholder="ابحث عن محافظة..."
                value={govSearch}
                onChange={(e) => setGovSearch(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="nataj-olive-pill"
              onClick={() => {
                setGovName('');
                setGovActive(true);
                setGovError(null);
                setGovModal({ mode: 'add' });
              }}
            >
              + إضافة محافظة
            </button>
          </div>
        </div>

        {govsQuery.isPending ? (
          <LoadingState label="جارٍ تحميل المحافظات..." />
        ) : govsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل المحافظات."
            onRetry={() => void govsQuery.refetch()}
          />
        ) : filteredGovs.length === 0 ? (
          <EmptyState title="لا توجد محافظات مطابقة" />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">اسم المحافظة</th>
                  <th scope="col" className="text-center">الحالة</th>
                  <th scope="col" className="text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredGovs.map((g) => (
                  <tr key={g.id}>
                    <td>#{g.id}</td>
                    <td><strong>{g.name}</strong></td>
                    <td className="text-center">
                      <span
                        className={`nataj-camp-status-pill ${g.is_active ? 'is-active' : 'is-paused'}`}
                      >
                        {g.is_active ? 'نشطة' : 'معطّلة'}
                      </span>
                    </td>
                    <td className="text-center">
                      <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="nataj-sage-pill"
                          style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem' }}
                          onClick={() => {
                            setGovName(g.name);
                            setGovActive(g.is_active);
                            setGovError(null);
                            setGovModal({ mode: 'edit', item: g });
                          }}
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          className="nataj-sage-pill"
                          style={{
                            padding: '0.3rem 0.7rem',
                            fontSize: '0.82rem',
                            color: g.is_active ? '#9e1c1c' : '#244b22',
                          }}
                          onClick={() => setConfirmToggle({ kind: 'gov', item: g })}
                        >
                          {g.is_active ? 'تعطيل' : 'تفعيل'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Districts Section */}
      <section className="nataj-table-card" aria-label="إدارة المديريات">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '1rem 1.25rem 0.75rem',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#2f4329' }}>
            المديريات ({dists.length})
          </h2>

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label="تصفية المديريات حسب المحافظة"
              className="nataj-pill-input"
              style={{ width: 'auto', minWidth: '180px' }}
              value={selectedGovFilter}
              onChange={(e) => setSelectedGovFilter(Number(e.target.value) || 0)}
            >
              <option value={0}>جميع المحافظات</option>
              {govs.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="nataj-olive-pill"
              onClick={() => {
                setDistName('');
                setDistGovId(selectedGovFilter || govs[0]?.id || 0);
                setDistActive(true);
                setDistError(null);
                setDistModal({ mode: 'add' });
              }}
            >
              + إضافة مديرية
            </button>
          </div>
        </div>

        {distsQuery.isPending ? (
          <LoadingState label="جارٍ تحميل المديريات..." />
        ) : distsQuery.isError ? (
          <ErrorState
            message="تعذر تحميل المديريات."
            onRetry={() => void distsQuery.refetch()}
          />
        ) : dists.length === 0 ? (
          <EmptyState title="لا توجد مديريات مسجلة في هذا الفلتر" />
        ) : (
          <div className="nataj-table-scroll">
            <table className="nataj-emp-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">اسم المديرية</th>
                  <th scope="col">المحافظة</th>
                  <th scope="col" className="text-center">الحالة</th>
                  <th scope="col" className="text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {dists.map((d) => {
                  const govLabel =
                    d.governorate_name ||
                    govs.find((g) => g.id === d.governorate_id)?.name ||
                    `#${d.governorate_id}`;
                  return (
                    <tr key={d.id}>
                      <td>#{d.id}</td>
                      <td><strong>{d.name}</strong></td>
                      <td>{govLabel}</td>
                      <td className="text-center">
                        <span
                          className={`nataj-camp-status-pill ${d.is_active ? 'is-active' : 'is-paused'}`}
                        >
                          {d.is_active ? 'نشطة' : 'معطّلة'}
                        </span>
                      </td>
                      <td className="text-center">
                        <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                          <button
                            type="button"
                            className="nataj-sage-pill"
                            style={{ padding: '0.3rem 0.7rem', fontSize: '0.82rem' }}
                            onClick={() => {
                              setDistName(d.name);
                              setDistGovId(d.governorate_id);
                              setDistActive(d.is_active);
                              setDistError(null);
                              setDistModal({ mode: 'edit', item: d });
                            }}
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            className="nataj-sage-pill"
                            style={{
                              padding: '0.3rem 0.7rem',
                              fontSize: '0.82rem',
                              color: d.is_active ? '#9e1c1c' : '#244b22',
                            }}
                            onClick={() =>
                              setConfirmToggle({ kind: 'dist', item: d })
                            }
                          >
                            {d.is_active ? 'تعطيل' : 'تفعيل'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Governorate Modal */}
      {govModal ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setGovModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="nataj-inline-modal"
            style={{ maxWidth: '440px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2>
                {govModal.mode === 'edit' ? 'تعديل محافظة' : 'إضافة محافظة جديدة'}
              </h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setGovModal(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            {govError ? (
              <div className="form-banner-error" role="alert">
                {govError}
              </div>
            ) : null}
            <form className="form-stack" onSubmit={handleSaveGov}>
              <div className="form-field">
                <label htmlFor="admin_gov_name">اسم المحافظة</label>
                <input
                  id="admin_gov_name"
                  type="text"
                  className="nataj-pill-input"
                  value={govName}
                  onChange={(e) => setGovName(e.target.value)}
                  required
                />
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <input
                  type="checkbox"
                  checked={govActive}
                  onChange={(e) => setGovActive(e.target.checked)}
                />
                <span>نشطة وتظهر للمستخدمين</span>
              </label>
              <button
                type="submit"
                className="nataj-olive-pill"
                disabled={saveGovMutation.isPending}
                style={{ justifyContent: 'center' }}
              >
                {saveGovMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ المحافظة'}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {/* District Modal */}
      {distModal ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setDistModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="nataj-inline-modal"
            style={{ maxWidth: '440px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2>
                {distModal.mode === 'edit' ? 'تعديل مديرية' : 'إضافة مديرية جديدة'}
              </h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setDistModal(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>
            {distError ? (
              <div className="form-banner-error" role="alert">
                {distError}
              </div>
            ) : null}
            <form className="form-stack" onSubmit={handleSaveDist}>
              <div className="form-field">
                <label htmlFor="admin_dist_gov">المحافظة</label>
                <select
                  id="admin_dist_gov"
                  className="nataj-pill-input"
                  value={distGovId}
                  onChange={(e) => setDistGovId(Number(e.target.value) || 0)}
                >
                  <option value={0}>اختر المحافظة</option>
                  {govs.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label htmlFor="admin_dist_name">اسم المديرية</label>
                <input
                  id="admin_dist_name"
                  type="text"
                  className="nataj-pill-input"
                  value={distName}
                  onChange={(e) => setDistName(e.target.value)}
                  required
                />
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <input
                  type="checkbox"
                  checked={distActive}
                  onChange={(e) => setDistActive(e.target.checked)}
                />
                <span>نشطة وتظهر للمستخدمين</span>
              </label>
              <button
                type="submit"
                className="nataj-olive-pill"
                disabled={saveDistMutation.isPending}
                style={{ justifyContent: 'center' }}
              >
                {saveDistMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ المديرية'}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <ActionConfirmModal
        isOpen={Boolean(confirmToggle)}
        title={
          confirmToggle?.item.is_active ? 'تأكيد التعطيل' : 'تأكيد التفعيل'
        }
        description={
          confirmToggle
            ? `هل تريد ${confirmToggle.item.is_active ? 'تعطيل' : 'تفعيل'} ${confirmToggle.kind === 'gov' ? 'محافظة' : 'مديرية'} «${confirmToggle.item.name}»؟`
            : ''
        }
        confirmLabel={confirmToggle?.item.is_active ? 'تأكيد التعطيل' : 'تأكيد التفعيل'}
        cancelLabel="تراجع"
        danger={Boolean(confirmToggle?.item.is_active)}
        isPending={toggleMutation.isPending}
        onConfirm={() => toggleMutation.mutate()}
        onClose={() => setConfirmToggle(null)}
      />
    </div>
  );
}
