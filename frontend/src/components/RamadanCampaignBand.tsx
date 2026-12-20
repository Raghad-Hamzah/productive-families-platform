import { PackageIcon } from './AppIcons';

function CrescentIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15.8 18.8C11.6 18.8 8.2 15.4 8.2 11.2C8.2 8.2 9.9 5.6 12.4 4.3C8.2 4.6 5 8 5 12.3C5 16.7 8.6 20.3 13 20.3C15.5 20.3 17.7 19.1 19.1 17.3C18.1 18.2 17 18.8 15.8 18.8Z"
        fill="currentColor"
      />
    </svg>
  );
}

function RamadanMosqueArtwork() {
  return (
    <svg
      className="nataj-pf-ramadan-svg"
      viewBox="0 0 260 120"
      fill="none"
      aria-hidden="true"
    >
      {/* Hanging lanterns */}
      <g stroke="#d99a56" strokeWidth="1.5" fill="#e6ae6e" fillOpacity="0.65">
        <line x1="36" y1="0" x2="36" y2="26" />
        <path d="M31 26 L41 26 L44 38 L39 48 L33 48 L28 38 Z" />
        <circle cx="36" cy="51" r="2" />
        <line x1="76" y1="0" x2="76" y2="18" />
        <path d="M72 18 L80 18 L82 28 L78 36 L74 36 L70 28 Z" />
        <line x1="210" y1="0" x2="210" y2="24" />
        <path d="M205 24 L215 24 L218 36 L213 46 L207 46 L202 36 Z" />
      </g>

      {/* Crescent moon above mosque */}
      <path
        d="M126 18 C122 18 119 15 119 11 C119 8 121 5.5 123.5 4.4 C119 4.8 115.5 8 115.5 12 C115.5 16.2 119 19.6 123.5 19.6 C126 19.6 128 18.5 129.3 16.8 C128.3 17.5 127.2 18 126 18 Z"
        fill="#e1a968"
        fillOpacity="0.72"
      />

      {/* Mosque skyline silhouette */}
      <g fill="#e5b379" fillOpacity="0.58">
        <rect x="48" y="54" width="10" height="66" />
        <path d="M46 54 L53 38 L60 54 Z" />
        <rect x="45" y="64" width="16" height="4" rx="1" />

        <rect x="192" y="52" width="10" height="68" />
        <path d="M190 52 L197 36 L204 52 Z" />
        <rect x="189" y="62" width="16" height="4" rx="1" />

        <path d="M74 86 C74 68 96 68 96 86 Z" />
        <path d="M154 86 C154 68 176 68 176 86 Z" />

        <path d="M100 84 C100 50 150 50 150 84 Z" />
        <line x1="125" y1="42" x2="125" y2="56" stroke="#d99a56" strokeWidth="2" />

        <rect x="30" y="84" width="194" height="36" rx="2" />
      </g>

      <g fill="#fae6d2" fillOpacity="0.85">
        <path d="M80 120 L80 100 C80 94 90 94 90 100 L90 120 Z" />
        <path d="M117 120 L117 95 C117 87 133 87 133 95 L133 120 Z" />
        <path d="M160 120 L160 100 C160 94 170 94 170 100 L170 120 Z" />
      </g>
    </svg>
  );
}

type RamadanCampaignBandProps = {
  title: string;
  checked: boolean;
  onToggle: () => void;
  quantityValue: string;
  onQuantityChange: (value: string) => void;
  quantityInputId?: string;
  quantityError?: string;
  greenSwitch?: boolean;
};

/** Warm peach-orange seasonal campaign band with mosque/lantern artwork. */
export function RamadanCampaignBand({
  title,
  checked,
  onToggle,
  quantityValue,
  onQuantityChange,
  quantityInputId = 'campaign-qty',
  quantityError,
  greenSwitch = false,
}: RamadanCampaignBandProps) {
  return (
    <section className="nataj-pf-ramadan-band">
      <div className="nataj-pf-ramadan-main">
        <div className="nataj-pf-band-header is-ramadan">
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={`المشاركة في ${title}`}
            className={`nataj-switch-btn${greenSwitch ? ' is-sage-green' : ' is-ramadan'}${checked ? ' is-checked' : ''}`}
            onClick={onToggle}
          >
            <span className="nataj-switch-knob" />
          </button>
          <span className="nataj-pf-crescent-icon">
            <CrescentIcon size={20} />
          </span>
          <strong>{title}</strong>
        </div>

        <div className="nataj-pf-ramadan-qty-wrap">
          <div className="nataj-pf-field">
            <label htmlFor={quantityInputId}>
              الكمية <span aria-hidden="true">*</span>
            </label>
            <div className="nataj-pf-control-wrap">
              <span className="nataj-pf-control-icon" aria-hidden="true">
                <PackageIcon size={17} />
              </span>
              <input
                id={quantityInputId}
                type="number"
                min="0"
                placeholder="أدخل الكمية"
                className="nataj-pf-input has-icon"
                value={quantityValue}
                onChange={(event) => onQuantityChange(event.target.value)}
              />
            </div>
            {quantityError ? (
              <span className="nataj-inline-error">{quantityError}</span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="nataj-pf-ramadan-art">
        <RamadanMosqueArtwork />
      </div>
    </section>
  );
}
