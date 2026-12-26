import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useCart } from '../app/useCart';
import { useFavorites } from '../app/useFavorites';
import {
  CameraIcon,
  CartIcon,
  CloseIcon,
  HeartIcon,
  PinIcon,
  ShareIcon,
  StoreIcon,
  TagIcon,
  TrashIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { LocationFields } from '../components/LocationFields';
import { formatCurrencyArabic } from '../services/catalogService';
import {
  chatCoordinator,
  deleteCoordinatorSession,
  getCoordinatorSession,
  listCoordinatorSessions,
  speakCoordinatorText,
  swapCoordinatorItem,
  transcribeCoordinatorAudio,
} from '../services/coordinatorService';
import {
  getDistrictsByGovernorate,
  getGovernorates,
} from '../services/locationsService';
import type { Currency } from '../types/common';
import type {
  CoordinatorBudgetOption,
  CoordinatorChatContext,
  CoordinatorChatHistoryItem,
  CoordinatorChatPayload,
  CoordinatorCurrentPlanItem,
  CoordinatorPlanItem,
  CoordinatorPlanResponse,
  CoordinatorPriceMode,
  CoordinatorSessionDetail,
  CoordinatorSimilarProduct,
  CoordinatorSwapAlternative,
  GeoPriority,
} from '../types/coordinator';
import { extractSubmissionError } from '../utils/formErrors';
import './catalogPages.css';
import './coordinatorPage.css';

const GEO_PRIORITY_META: Record<
  GeoPriority,
  { label: string; className: string }
> = {
  same_district: { label: 'نفس المديرية', className: 'is-same-district' },
  same_governorate: { label: 'نفس المحافظة', className: 'is-same-governorate' },
  other: { label: 'منطقة مجاورة', className: 'is-other-area' },
};

const MAX_HISTORY_MESSAGES = 16;
const GUEST_SESSIONS_STORAGE_KEY = 'nataj_coord_guest_sessions_v1';
const GUEST_ACTIVE_SESSION_KEY = 'nataj_coord_guest_active_v1';

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

type CoordinatorLocationState = {
  occasion?: string;
  message?: string;
} | null;

type LocalChatContext = {
  occasion: string;
  budget: string;
  currency: Currency | null;
  preferences: string[];
  governorateId: number;
  districtId: number;
  governorateName: string;
  districtName: string;
  singleStorePreferred: boolean;
  priceMode: CoordinatorPriceMode;
};

type ChatMessage =
  | {
      id: string;
      kind: 'user';
      text: string;
      time: string;
      imagePreviewUrl?: string | null;
    }
  | {
      id: string;
      kind: 'assistant_text';
      text: string;
      time: string;
      subtle?: boolean;
      similarProducts?: CoordinatorSimilarProduct[];
      imageMatchMode?: string;
    }
  | {
      id: string;
      kind: 'assistant_loading';
      text: string;
      time: string;
    }
  | {
      id: string;
      kind: 'assistant_error';
      text: string;
      time: string;
      retryPayload: CoordinatorChatPayload;
    }
  | {
      id: string;
      kind: 'assistant_plan';
      reply?: string;
      plan: CoordinatorPlanResponse;
      time: string;
    };

type GuestSessionRecord = {
  id: string;
  title: string;
  preview: string;
  updated_at: string;
  context: LocalChatContext;
  messages: ChatMessage[];
  suggestedReplies: string[];
  budgetOptions: CoordinatorBudgetOption[];
  lockedProductIds: number[];
  excludedProductIds: number[];
};

type LiveCallPhase = 'idle' | 'listening' | 'analyzing' | 'speaking';

function isValidPriceMode(value: unknown): value is CoordinatorPriceMode {
  return value === 'balanced' || value === 'cheaper' || value === 'premium';
}

function getDefaultContext(initialOccasion = ''): LocalChatContext {
  return {
    occasion: initialOccasion.trim(),
    budget: '',
    currency: null,
    preferences: [],
    governorateId: 0,
    districtId: 0,
    governorateName: '',
    districtName: '',
    singleStorePreferred: false,
    priceMode: 'balanced',
  };
}

function getUserActiveSessionKey(userId: number | string): string {
  return `nataj_coord_active_session_${userId}`;
}

function loadGuestSessions(): GuestSessionRecord[] {
  try {
    const raw = localStorage.getItem(GUEST_SESSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as GuestSessionRecord[]) : [];
  } catch {
    return [];
  }
}

function saveGuestSessions(sessions: GuestSessionRecord[]) {
  try {
    localStorage.setItem(
      GUEST_SESSIONS_STORAGE_KEY,
      JSON.stringify(sessions.slice(0, 20)),
    );
  } catch {
    // ignore storage quota errors
  }
}

function getNowHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatIsoTime(iso?: string): string {
  if (!iso) return getNowHHMM();
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return getNowHHMM();
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function formatSessionDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return date.toLocaleDateString('ar-YE', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

let nextMessageSeq = 1;
function createMessageId(prefix: string): string {
  nextMessageSeq += 1;
  return `${prefix}-${Date.now()}-${nextMessageSeq}`;
}

function formatNumericAmount(raw: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return raw;
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(num);
}

function formatShortCurrency(currency: Currency): string {
  return currency === 'SAR' ? 'ر.س' : 'ر.ي';
}

function mapPlanToCurrentItems(
  plan: CoordinatorPlanResponse,
): CoordinatorCurrentPlanItem[] {
  return plan.items.map((item) => ({
    slot_key: item.slot_key,
    slot_label: item.slot_label,
    product_id: item.product.id,
    product_name: item.product.name,
    store_id: item.product.store_id,
    effective_price: item.effective_price,
  }));
}

function buildBundleShareSummary(plan: CoordinatorPlanResponse): string {
  const cur = formatCurrencyArabic(plan.currency);
  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const lines: string[] = [
    `🌿 باقة «نتاج» المنسّقة — ${plan.occasion || 'مناسبة خاصة'}`,
    plan.summary ? plan.summary : '',
    '──────────────────',
  ];

  plan.items.forEach((item, idx) => {
    const storeUrl = item.product.store_username
      ? `${origin}/stores/@${item.product.store_username.replace(/^@/, '')}`
      : `${origin}/stores/${item.product.store_id}`;
    lines.push(
      `${idx + 1}) [${item.slot_label}] ${item.product.name} — ${formatNumericAmount(item.effective_price)} ${cur}`,
    );
    lines.push(`   المتجر: ${item.product.store_name} (${storeUrl})`);
  });

  lines.push('──────────────────');
  lines.push(`💰 الإجمالي: ${formatNumericAmount(plan.total_price)} ${cur}`);
  lines.push(`👛 المتبقي من الميزانية: ${formatNumericAmount(plan.remaining_budget)} ${cur}`);
  if (Number(plan.total_savings) > 0) {
    lines.push(`🎁 إجمالي التوفير: ${formatNumericAmount(plan.total_savings)} ${cur}`);
  }
  return lines.filter(Boolean).join('\n');
}

function recalculatePlanAfterSwap(
  currentPlan: CoordinatorPlanResponse,
  slotIndex: number,
  alternative: CoordinatorSwapAlternative,
): CoordinatorPlanResponse {
  const updatedItems = currentPlan.items.map((item, idx) => {
    if (idx !== slotIndex) return item;
    return {
      ...item,
      product: alternative.product,
      effective_price: alternative.effective_price,
      original_price: alternative.original_price,
      has_active_offer: alternative.has_active_offer,
      savings: alternative.savings,
      match_reason: alternative.match_reason,
      geo_priority: alternative.geo_priority,
    };
  });

  const totalPriceNum = updatedItems.reduce(
    (sum, item) => sum + (Number(item.effective_price) || 0),
    0,
  );
  const totalOriginalNum = updatedItems.reduce(
    (sum, item) => sum + (Number(item.original_price) || 0),
    0,
  );
  const totalSavingsNum = Math.max(0, totalOriginalNum - totalPriceNum);
  const budgetNum = Number(currentPlan.budget) || 0;
  const remainingNum = budgetNum - totalPriceNum;
  const distinctStores = new Set(updatedItems.map((item) => item.product.store_id));
  const sameDistrictCount = updatedItems.filter(
    (item) => item.geo_priority === 'same_district',
  ).length;

  return {
    ...currentPlan,
    items: updatedItems,
    total_price: totalPriceNum.toFixed(2),
    total_original_price: totalOriginalNum.toFixed(2),
    total_savings: totalSavingsNum.toFixed(2),
    remaining_budget: remainingNum.toFixed(2),
    within_budget: remainingNum >= 0,
    stores_count: distinctStores.size,
    same_district_count: sameDistrictCount,
  };
}

function buildInitialPromptText(occasion: string, message: string): string {
  const cleanOccasion = occasion.trim();
  const cleanMessage = message.trim();
  if (cleanOccasion && cleanMessage) {
    return `أريد تنسيق ${cleanOccasion} — ${cleanMessage}`;
  }
  if (cleanMessage) {
    return cleanMessage;
  }
  if (cleanOccasion) {
    return `أريد تنسيق مناسبة ${cleanOccasion}`;
  }
  return '';
}

function serializeHistory(messages: ChatMessage[]): CoordinatorChatHistoryItem[] {
  const history: CoordinatorChatHistoryItem[] = [];
  for (const msg of messages) {
    if (msg.kind === 'user') {
      history.push({ role: 'user', content: msg.text });
    } else if (msg.kind === 'assistant_text') {
      history.push({ role: 'assistant', content: msg.text });
    } else if (msg.kind === 'assistant_plan') {
      const content = msg.reply || msg.plan.summary;
      if (content) {
        history.push({ role: 'assistant', content });
      }
    }
  }
  return history.slice(-MAX_HISTORY_MESSAGES);
}

function hydrateSessionMessages(session: CoordinatorSessionDetail): ChatMessage[] {
  const restored: ChatMessage[] = [];
  let hasPlanMessage = false;

  if (Array.isArray(session.messages) && session.messages.length > 0) {
    for (const entry of session.messages) {
      const time = formatIsoTime(entry.created_at);
      const msgRole = entry.role ?? entry.sender_type;
      const msgText = entry.content ?? entry.message ?? '';
      const msgPlan = entry.plan ?? entry.metadata?.plan ?? null;
      const msgSimilar =
        entry.similar_products ?? entry.metadata?.similar_products ?? undefined;
      const msgImageMode =
        entry.image_match_mode ?? entry.metadata?.image_match_mode ?? undefined;

      if (msgRole === 'user') {
        restored.push({
          id: createMessageId('restored-user'),
          kind: 'user',
          text: msgText,
          time,
        });
      } else if (msgPlan) {
        hasPlanMessage = true;
        restored.push({
          id: createMessageId('restored-plan'),
          kind: 'assistant_plan',
          reply: msgText || undefined,
          plan: msgPlan,
          time,
        });
      } else {
        restored.push({
          id: createMessageId('restored-assistant'),
          kind: 'assistant_text',
          text: msgText,
          time,
          ...(Array.isArray(msgSimilar) && msgSimilar.length > 0
            ? { similarProducts: msgSimilar }
            : {}),
          ...(msgImageMode ? { imageMatchMode: msgImageMode } : {}),
        });
      }
    }
  } else if (Array.isArray(session.history) && session.history.length > 0) {
    const time = formatIsoTime(session.updated_at);
    for (const entry of session.history) {
      restored.push(
        entry.role === 'user'
          ? {
              id: createMessageId('restored-user'),
              kind: 'user',
              text: entry.content,
              time,
            }
          : {
              id: createMessageId('restored-assistant'),
              kind: 'assistant_text',
              text: entry.content,
              time,
            },
      );
    }
  }

  const standalonePlan = session.latest_plan ?? session.plan ?? null;
  if (standalonePlan && !hasPlanMessage) {
    restored.push({
      id: createMessageId('restored-plan'),
      kind: 'assistant_plan',
      reply: standalonePlan.summary || undefined,
      plan: standalonePlan,
      time: formatIsoTime(session.updated_at),
    });
  }

  return restored;
}

function NatajRobotMascot({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      viewBox={compact ? '0 0 80 80' : '0 0 150 155'}
      className={compact ? 'nataj-robot-mini-svg' : 'nataj-robot-hero-svg'}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="natajBotBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e3e8df" />
        </linearGradient>
        <linearGradient id="natajBotGreen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6ea544" />
          <stop offset="100%" stopColor="#356426" />
        </linearGradient>
      </defs>

      {compact ? (
        <g transform="translate(8, 6) scale(0.45)">
          <path d="M72 32 C68 18 52 10 42 14 C46 26 58 32 72 32 Z" fill="url(#natajBotGreen)" />
          <path d="M76 32 C80 14 96 6 108 12 C102 24 90 32 76 32 Z" fill="#5e9638" />
          <path d="M74 30 L74 44" stroke="#477a2b" strokeWidth="4" strokeLinecap="round" />
          <rect x="20" y="64" width="16" height="32" rx="8" fill="url(#natajBotGreen)" />
          <rect x="112" y="64" width="16" height="32" rx="8" fill="url(#natajBotGreen)" />
          <rect x="30" y="42" width="88" height="72" rx="34" fill="url(#natajBotBody)" stroke="#cfd7c9" strokeWidth="3" />
          <rect x="42" y="56" width="64" height="44" rx="18" fill="#1e2a22" />
          <path d="M54 74 Q60 66 66 74" stroke="#b5f2c4" strokeWidth="4.5" strokeLinecap="round" fill="none" />
          <path d="M82 74 Q88 66 94 74" stroke="#b5f2c4" strokeWidth="4.5" strokeLinecap="round" fill="none" />
          <path d="M64 86 Q74 95 84 86" stroke="#b5f2c4" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M44 120 Q74 112 104 120 L108 148 Q74 156 40 148 Z" fill="url(#natajBotBody)" stroke="#cfd7c9" strokeWidth="3" />
        </g>
      ) : (
        <g>
          <line x1="116" y1="30" x2="124" y2="20" stroke="#5d9438" strokeWidth="3" strokeLinecap="round" />
          <line x1="124" y1="42" x2="136" y2="38" stroke="#5d9438" strokeWidth="3" strokeLinecap="round" />
          <line x1="124" y1="54" x2="134" y2="56" stroke="#5d9438" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M68 34 C62 18 44 10 34 16 C40 28 54 34 68 34 Z" fill="url(#natajBotGreen)" />
          <path d="M72 34 C78 14 96 4 108 12 C102 26 88 34 72 34 Z" fill="#639b3c" />
          <path d="M70 32 L70 46" stroke="#477a2b" strokeWidth="4" strokeLinecap="round" />
          <rect x="16" y="66" width="15" height="32" rx="7.5" fill="url(#natajBotGreen)" />
          <rect x="109" y="66" width="15" height="32" rx="7.5" fill="url(#natajBotGreen)" />
          <rect x="26" y="44" width="88" height="72" rx="34" fill="url(#natajBotBody)" stroke="#cfd7c9" strokeWidth="2.5" />
          <rect x="38" y="57" width="64" height="44" rx="18" fill="#1e2a22" />
          <path d="M50 75 Q56 67 62 75" stroke="#c3f7cf" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M78 75 Q84 67 90 75" stroke="#c3f7cf" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M60 87 Q70 95 80 87" stroke="#c3f7cf" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <rect x="58" y="114" width="24" height="8" rx="4" fill="#9ea899" />
          <path d="M36 126 Q70 116 104 126 L108 154 L32 154 Z" fill="url(#natajBotBody)" stroke="#cfd7c9" strokeWidth="2.5" />
          <path d="M36 132 Q22 140 24 154 L36 154 Z" fill="#dbe2d6" stroke="#c3ccb9" strokeWidth="2" />
          <path d="M104 134 Q120 124 128 108" stroke="#c8d1c2" strokeWidth="11" strokeLinecap="round" fill="none" />
          <circle cx="131" cy="102" r="10" fill="#5b6656" />
          <line x1="125" y1="95" x2="122" y2="87" stroke="#5b6656" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="131" y1="93" x2="131" y2="85" stroke="#5b6656" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="137" y1="95" x2="140" y2="88" stroke="#5b6656" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

function BannerLeaves({ side }: { side: 'right' | 'left' }) {
  return (
    <svg
      viewBox="0 0 120 160"
      className={`nataj-coord-banner-leaf is-${side}`}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M10 150 C36 112 68 74 108 16"
        stroke="#4f7339"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M32 118 C14 104 14 82 28 70 C40 84 40 104 32 118 Z"
        fill="#6e9150"
        fillOpacity="0.88"
      />
      <path
        d="M56 88 C38 72 42 50 58 40 C68 56 66 74 56 88 Z"
        fill="#597e3f"
        fillOpacity="0.85"
      />
      <path
        d="M80 56 C68 42 74 22 90 16 C96 32 90 46 80 56 Z"
        fill="#7da15e"
        fillOpacity="0.82"
      />
      <path
        d="M44 108 C64 114 82 108 94 94 C78 88 58 94 44 108 Z"
        fill="#6a8d4d"
        fillOpacity="0.78"
      />
      <path
        d="M68 76 C86 80 102 74 112 60 C96 56 80 62 68 76 Z"
        fill="#82a565"
        fillOpacity="0.72"
      />
    </svg>
  );
}

function YemenFlagIcon() {
  return (
    <svg width="20" height="14" viewBox="0 0 21 15" aria-hidden="true" className="nataj-flag-svg">
      <rect width="21" height="5" y="0" fill="#ce1126" rx="1" />
      <rect width="21" height="5" y="5" fill="#ffffff" />
      <rect width="21" height="5" y="10" fill="#111111" rx="1" />
    </svg>
  );
}

function SaudiFlagIcon() {
  return (
    <svg width="20" height="14" viewBox="0 0 21 15" aria-hidden="true" className="nataj-flag-svg">
      <rect width="21" height="15" fill="#006c35" rx="2" />
      <line x1="4" y1="9.5" x2="17" y2="9.5" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
      <line x1="5" y1="6" x2="16" y2="6" stroke="#ffffff" strokeWidth="1.2" strokeDasharray="2 1.5" strokeLinecap="round" />
    </svg>
  );
}

export function CoordinatorPage() {
  const { user, profile, isAuthenticated } = useAuth();
  const { addToCart } = useCart();
  const { isFavorited, toggleFavorite } = useFavorites();
  const [addedToCartIds, setAddedToCartIds] = useState<Record<string, boolean>>(
    {},
  );
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const routeState = (location.state as CoordinatorLocationState) ?? null;

  const initialOccasion =
    searchParams.get('occasion') ?? routeState?.occasion ?? '';
  const initialMessage =
    searchParams.get('q') ??
    searchParams.get('message') ??
    routeState?.message ??
    '';
  const hasIncomingPrompt = Boolean(
    buildInitialPromptText(initialOccasion, initialMessage),
  );

  // استرجاع جلسة الزائر الأولية مرة واحدة عند التهيئة (بدون setState داخل useEffect)
  const initialGuestState = useMemo(() => {
    if (hasIncomingPrompt) return null;
    const stored = loadGuestSessions();
    if (stored.length === 0) return null;
    let activeId: string | null = null;
    try {
      activeId = localStorage.getItem(GUEST_ACTIVE_SESSION_KEY);
    } catch {
      activeId = null;
    }
    return stored.find((s) => s.id === activeId) ?? stored[0] ?? null;
  }, [hasIncomingPrompt]);

  // Guest local sessions state
  const [guestSessions, setGuestSessions] = useState<GuestSessionRecord[]>(() =>
    loadGuestSessions(),
  );
  const [activeGuestId, setActiveGuestId] = useState<string | null>(
    () => initialGuestState?.id ?? null,
  );

  const [sessionId, setSessionId] = useState<number | string | null>(null);
  const [context, setContext] = useState<LocalChatContext>(() =>
    initialGuestState?.context ?? getDefaultContext(initialOccasion),
  );

  const [messages, setMessages] = useState<ChatMessage[]>(
    () => initialGuestState?.messages ?? [],
  );
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>(
    () => initialGuestState?.suggestedReplies ?? [],
  );
  const [budgetOptions, setBudgetOptions] = useState<CoordinatorBudgetOption[]>(
    () => initialGuestState?.budgetOptions ?? [],
  );
  const [lockedProductIds, setLockedProductIds] = useState<number[]>(
    () => initialGuestState?.lockedProductIds ?? [],
  );
  const [excludedProductIds, setExcludedProductIds] = useState<number[]>(
    () => initialGuestState?.excludedProductIds ?? [],
  );
  const [savedBundleMsgIds, setSavedBundleMsgIds] = useState<
    Record<string, boolean>
  >({});
  const [copiedBundleMsgIds, setCopiedBundleMsgIds] = useState<
    Record<string, boolean>
  >({});

  const [inputText, setInputText] = useState('');
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(
    null,
  );
  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [copiedTextMsgId, setCopiedTextMsgId] = useState<string | null>(null);
  const [locationClearedByUser, setLocationClearedByUser] = useState(false);
  const [isSidebarDrawerOpen, setIsSidebarDrawerOpen] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  // Voice dictation + TTS + Live Call state
  const [isRecording, setIsRecording] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [liveCallOpen, setLiveCallOpen] = useState(false);
  const [liveCallPhase, setLiveCallPhase] = useState<LiveCallPhase>('idle');

  const [swapState, setSwapState] = useState<{
    messageId: string;
    slotIndex: number;
    item: CoordinatorPlanItem;
    alternatives: CoordinatorSwapAlternative[];
    error: string | null;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);
  const bargeInStreamRef = useRef<MediaStream | null>(null);
  const bargeInContextRef = useRef<AudioContext | null>(null);
  const bargeInIntervalRef = useRef<number | null>(null);
  const liveCallActiveRef = useRef(false);
  const initialAutoSentRef = useRef(false);
  const autoRestoredRef = useRef(false);

  // Refs synced to latest state so live-call closures never become stale
  const sessionIdRef = useRef<number | string | null>(sessionId);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const contextRef = useRef<LocalChatContext>(context);
  const lockedProductIdsRef = useRef<number[]>(lockedProductIds);
  const excludedProductIdsRef = useRef<number[]>(excludedProductIds);
  const handleSendMessageRef = useRef<
    (
      rawMessage: string,
      overrides?: {
        lockedIds?: number[];
        excludedIds?: number[];
        imageFile?: File | null;
        imagePreview?: string | null;
        voiceMode?: boolean;
      },
    ) => Promise<string | null>
  >(async () => null);
  const startLiveCallTurnRef = useRef<() => void>(() => {});

  const effectiveGovernorateId = locationClearedByUser
    ? 0
    : context.governorateId || profile?.governorateId || 0;
  const effectiveDistrictId = locationClearedByUser
    ? 0
    : context.districtId || profile?.districtId || 0;

  const governoratesQuery = useQuery({
    queryKey: ['governorates'],
    queryFn: getGovernorates,
    staleTime: 5 * 60 * 1000,
  });

  const districtsQuery = useQuery({
    queryKey: ['districts', effectiveGovernorateId],
    queryFn: () => getDistrictsByGovernorate(effectiveGovernorateId),
    enabled: effectiveGovernorateId > 0,
    staleTime: 5 * 60 * 1000,
  });

  const sessionsQuery = useQuery({
    queryKey: ['coordinator', 'sessions'],
    queryFn: listCoordinatorSessions,
    enabled: isAuthenticated,
    retry: false,
  });

  const chatMutation = useMutation({
    mutationFn: chatCoordinator,
  });

  const transcribeMutation = useMutation({
    mutationFn: (blob: Blob) => transcribeCoordinatorAudio(blob),
  });

  const swapMutation = useMutation({
    mutationFn: swapCoordinatorItem,
  });

  const openSessionMutation = useMutation({
    mutationFn: getCoordinatorSession,
  });

  const deleteSessionMutation = useMutation({
    mutationFn: deleteCoordinatorSession,
    onSuccess: (_res, deletedId) => {
      void queryClient.invalidateQueries({
        queryKey: ['coordinator', 'sessions'],
      });
      if (sessionId !== null && String(sessionId) === String(deletedId)) {
        setSessionId(null);
        if (user?.id) {
          try {
            localStorage.removeItem(getUserActiveSessionKey(user.id));
          } catch {
            // ignore
          }
        }
      }
    },
    onError: (err) => {
      setSessionsError(
        extractSubmissionError(err, 'تعذر حذف التنسيق السابق حاليًا.').message,
      );
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length]);

  const selectedGovName =
    context.governorateName ||
    governoratesQuery.data?.find((g) => g.id === effectiveGovernorateId)?.name ||
    '';
  const selectedDistName =
    context.districtName ||
    districtsQuery.data?.find((d) => d.id === effectiveDistrictId)?.name ||
    '';

  const hydrateFromServerSession = useCallback(
    (detail: CoordinatorSessionDetail) => {
      setSessionId(detail.id);
      if (user?.id) {
        try {
          localStorage.setItem(
            getUserActiveSessionKey(user.id),
            String(detail.id),
          );
        } catch {
          // ignore
        }
      }
      setSwapState(null);
      setLocationClearedByUser(Boolean(detail.context?.clear_location));

      const ctx = detail.context;
      setContext({
        occasion: ctx?.occasion ?? detail.occasion ?? '',
        budget:
          ctx?.budget !== undefined && ctx?.budget !== null
            ? String(ctx.budget)
            : detail.budget
              ? String(detail.budget)
              : '',
        currency:
          ctx?.currency === 'SAR' || ctx?.currency === 'YER'
            ? ctx.currency
            : detail.currency === 'SAR' || detail.currency === 'YER'
              ? detail.currency
              : null,
        preferences: Array.isArray(ctx?.preferences) ? ctx.preferences : [],
        governorateId: ctx?.governorate_id ?? 0,
        districtId: ctx?.district_id ?? 0,
        governorateName: ctx?.governorate_name ?? '',
        districtName: ctx?.district_name ?? '',
        singleStorePreferred: Boolean(ctx?.single_store_preferred),
        priceMode: isValidPriceMode(ctx?.price_mode)
          ? ctx.price_mode
          : 'balanced',
      });

      setLockedProductIds(
        detail.locked_product_ids ?? ctx?.locked_product_ids ?? [],
      );
      setExcludedProductIds(
        detail.excluded_product_ids ?? ctx?.excluded_product_ids ?? [],
      );

      let restoredReplies: string[] = [];
      if (
        Array.isArray(detail.suggested_replies) &&
        detail.suggested_replies.length > 0
      ) {
        restoredReplies = detail.suggested_replies;
      } else if (Array.isArray(detail.messages)) {
        for (let i = detail.messages.length - 1; i >= 0; i -= 1) {
          const entry = detail.messages[i];
          const candidate =
            entry.suggested_replies ?? entry.metadata?.suggested_replies;
          if (Array.isArray(candidate) && candidate.length > 0) {
            restoredReplies = candidate;
            break;
          }
        }
      }
      setSuggestedReplies(
        restoredReplies.filter(
          (item) => typeof item === 'string' && item.trim().length > 0,
        ),
      );
      setBudgetOptions([]);
      setMessages(hydrateSessionMessages(detail));
    },
    [user],
  );

  // استرجاع الجلسة المحفوظة تلقائيًا عند فتح /coordinator للمستخدم المسجّل
  useEffect(() => {
    if (hasIncomingPrompt || autoRestoredRef.current) {
      return;
    }

    if (isAuthenticated && user?.id) {
      if (sessionsQuery.isPending) {
        return;
      }
      autoRestoredRef.current = true;
      let savedId: string | null;
      try {
        savedId = localStorage.getItem(getUserActiveSessionKey(user.id));
      } catch {
        savedId = null;
      }
      const list = sessionsQuery.data ?? [];
      const targetId = savedId
        ? Number(savedId) || savedId
        : list.length > 0
          ? list[0].id
          : null;

      if (targetId !== null) {
        void getCoordinatorSession(targetId)
          .then((detail) => {
            hydrateFromServerSession(detail);
          })
          .catch(() => {
            // إذا لم تعد الجلسة موجودة، ابدأ نظيفًا
          });
      }
    }
  }, [
    isAuthenticated,
    user?.id,
    sessionsQuery.isPending,
    sessionsQuery.data,
    hasIncomingPrompt,
    hydrateFromServerSession,
  ]);

  // حفظ محادثة الزائر تلقائيًا في localStorage عند كل تحديث
  useEffect(() => {
    if (isAuthenticated || !activeGuestId) return;
    const persistableMessages = messages.filter(
      (m) => m.kind !== 'assistant_loading',
    );
    if (persistableMessages.length === 0) return;

    const firstUserMsg = persistableMessages.find((m) => m.kind === 'user');
    const lastMsg = persistableMessages[persistableMessages.length - 1];
    const title =
      context.occasion ||
      (firstUserMsg && firstUserMsg.kind === 'user'
        ? firstUserMsg.text.slice(0, 36)
        : 'محادثة منسّق');
    const preview =
      lastMsg.kind === 'assistant_plan'
        ? lastMsg.reply || lastMsg.plan.summary
        : lastMsg.kind === 'user' ||
            lastMsg.kind === 'assistant_text' ||
            lastMsg.kind === 'assistant_error'
          ? lastMsg.text.slice(0, 50)
          : '';

    const record: GuestSessionRecord = {
      id: activeGuestId,
      title,
      preview,
      updated_at: new Date().toISOString(),
      context,
      messages: persistableMessages.map((m) =>
        m.kind === 'user' ? { ...m, imagePreviewUrl: undefined } : m,
      ),
      suggestedReplies,
      budgetOptions,
      lockedProductIds,
      excludedProductIds,
    };

    const existing = loadGuestSessions();
    const next = [record, ...existing.filter((s) => s.id !== activeGuestId)].slice(
      0,
      20,
    );
    saveGuestSessions(next);
    try {
      localStorage.setItem(GUEST_ACTIVE_SESSION_KEY, activeGuestId);
    } catch {
      // ignore
    }
  }, [
    isAuthenticated,
    messages,
    context,
    suggestedReplies,
    budgetOptions,
    lockedProductIds,
    excludedProductIds,
    activeGuestId,
  ]);

  function applyExtractedContext(extracted?: CoordinatorChatContext | null) {
    if (!extracted) return;

    const hasExtractedLocation = Boolean(
      (extracted.governorate_id && extracted.governorate_id > 0) ||
        (extracted.district_id && extracted.district_id > 0),
    );
    if (hasExtractedLocation) {
      setLocationClearedByUser(false);
    }

    if (extracted.wants_reset_occasion) {
      setLockedProductIds(
        Array.isArray(extracted.locked_product_ids)
          ? extracted.locked_product_ids
          : [],
      );
    } else if (Array.isArray(extracted.locked_product_ids)) {
      setLockedProductIds(extracted.locked_product_ids);
    }

    if (Array.isArray(extracted.excluded_product_ids)) {
      setExcludedProductIds(extracted.excluded_product_ids);
    }

    setContext((prev) => {
      const baseOccasion = extracted.wants_reset_occasion ? '' : prev.occasion;
      const basePrefs = extracted.wants_reset_occasion ? [] : prev.preferences;
      const baseSingleStore = extracted.wants_reset_occasion
        ? false
        : prev.singleStorePreferred;
      const basePriceMode: CoordinatorPriceMode = extracted.wants_reset_occasion
        ? 'balanced'
        : prev.priceMode;

      const nextGovId =
        typeof extracted.governorate_id === 'number' &&
        extracted.governorate_id > 0
          ? extracted.governorate_id
          : prev.governorateId;

      const nextDistId =
        typeof extracted.district_id === 'number' && extracted.district_id > 0
          ? extracted.district_id
          : nextGovId !== prev.governorateId
            ? 0
            : prev.districtId;

      return {
        occasion:
          typeof extracted.occasion === 'string' && extracted.occasion.trim()
            ? extracted.occasion.trim()
            : baseOccasion,
        budget:
          extracted.budget !== undefined &&
          extracted.budget !== null &&
          String(extracted.budget).trim()
            ? String(extracted.budget).trim()
            : prev.budget,
        currency:
          extracted.currency === 'SAR' || extracted.currency === 'YER'
            ? extracted.currency
            : prev.currency,
        preferences:
          Array.isArray(extracted.preferences) &&
          extracted.preferences.length > 0
            ? extracted.preferences
            : basePrefs,
        governorateId: nextGovId,
        districtId: nextDistId,
        governorateName:
          typeof extracted.governorate_name === 'string' &&
          extracted.governorate_name.trim()
            ? extracted.governorate_name.trim()
            : nextGovId !== prev.governorateId
              ? ''
              : prev.governorateName,
        districtName:
          typeof extracted.district_name === 'string' &&
          extracted.district_name.trim()
            ? extracted.district_name.trim()
            : nextDistId !== prev.districtId
              ? ''
              : prev.districtName,
        singleStorePreferred:
          typeof extracted.single_store_preferred === 'boolean'
            ? extracted.single_store_preferred
            : baseSingleStore,
        priceMode: isValidPriceMode(extracted.price_mode)
          ? extracted.price_mode
          : basePriceMode,
      };
    });
  }

  function stopSpeakingAudio() {
    if (speakAbortRef.current) {
      speakAbortRef.current.abort();
      speakAbortRef.current = null;
    }
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.src = '';
      } catch {
        // ignore
      }
      activeAudioRef.current = null;
    }
    if (activeAudioUrlRef.current) {
      try {
        URL.revokeObjectURL(activeAudioUrlRef.current);
      } catch {
        // ignore
      }
      activeAudioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function speakWithBrowserFallback(text: string, onDone?: () => void) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeakingMsgId(null);
      onDone?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-SA';
    utterance.rate = 1.02;
    utterance.onend = () => {
      setSpeakingMsgId(null);
      onDone?.();
    };
    utterance.onerror = () => {
      setSpeakingMsgId(null);
      onDone?.();
    };
    window.speechSynthesis.speak(utterance);
  }

  function speakArabicText(
    text: string,
    msgId?: string,
    onDone?: () => void,
  ) {
    const cleanText = text.trim();
    if (!cleanText) {
      onDone?.();
      return;
    }

    const targetId = msgId ?? '__live__';
    if (msgId && speakingMsgId === msgId) {
      stopSpeakingAudio();
      setSpeakingMsgId(null);
      return;
    }

    stopSpeakingAudio();
    setSpeakingMsgId(targetId);

    const controller = new AbortController();
    speakAbortRef.current = controller;

    void speakCoordinatorText(cleanText, controller.signal)
      .then((audioBlob) => {
        if (controller.signal.aborted) return;
        const objectUrl = URL.createObjectURL(audioBlob);
        activeAudioUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        activeAudioRef.current = audio;

        const finish = () => {
          if (activeAudioRef.current === audio) {
            activeAudioRef.current = null;
          }
          if (activeAudioUrlRef.current === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            activeAudioUrlRef.current = null;
          }
          setSpeakingMsgId((prev) => (prev === targetId ? null : prev));
          onDone?.();
        };

        audio.onended = finish;
        audio.onerror = () => {
          if (activeAudioUrlRef.current === objectUrl) {
            URL.revokeObjectURL(objectUrl);
            activeAudioUrlRef.current = null;
          }
          activeAudioRef.current = null;
          speakWithBrowserFallback(cleanText, onDone);
        };

        void audio.play().catch(() => {
          if (controller.signal.aborted) return;
          speakWithBrowserFallback(cleanText, onDone);
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        speakWithBrowserFallback(cleanText, onDone);
      });
  }

  async function executeChatRequest(
    payload: CoordinatorChatPayload,
  ): Promise<string | null> {
    const loadingId = createMessageId('loading');
    const startTime = getNowHHMM();
    setSuggestedReplies([]);
    setBudgetOptions([]);
    setMessages((prev) => [
      ...prev,
      {
        id: loadingId,
        kind: 'assistant_loading',
        text: 'جارٍ تحليل الطلب وتجهيز الرد...',
        time: startTime,
      },
    ]);

    try {
      const response = await chatMutation.mutateAsync(payload);

      if (response.session_id !== undefined && response.session_id !== null) {
        setSessionId(response.session_id);
        if (isAuthenticated && user?.id) {
          try {
            localStorage.setItem(
              getUserActiveSessionKey(user.id),
              String(response.session_id),
            );
          } catch {
            // ignore
          }
          void queryClient.invalidateQueries({
            queryKey: ['coordinator', 'sessions'],
          });
        }
      }

      applyExtractedContext(response.extracted_context);

      if (Array.isArray(response.suggested_replies)) {
        setSuggestedReplies(
          response.suggested_replies.filter(
            (item) => typeof item === 'string' && item.trim().length > 0,
          ),
        );
      } else {
        setSuggestedReplies([]);
      }

      if (Array.isArray(response.budget_options)) {
        setBudgetOptions(response.budget_options);
      } else {
        setBudgetOptions([]);
      }

      const replyText =
        typeof response.reply === 'string' && response.reply.trim()
          ? response.reply.trim()
          : '';

      if (response.action === 'plan' && response.plan) {
        const finalReply = replyText || response.plan.summary || 'تم تجهيز باقة رائعة لك!';
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === loadingId
              ? {
                  id: createMessageId('plan'),
                  kind: 'assistant_plan',
                  reply: replyText || undefined,
                  plan: response.plan as CoordinatorPlanResponse,
                  time: getNowHHMM(),
                }
              : msg,
          ),
        );
        return finalReply;
      }

      const fallbackReply =
        replyText ||
        'مرحبًا بك! أخبرني بمناسبتك وميزانيتك وسأنسّق لك أفضل باقة من الأسر القريبة.';
      const similarProducts = Array.isArray(response.similar_products)
        ? response.similar_products
        : undefined;
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingId
            ? {
                id: createMessageId('reply'),
                kind: 'assistant_text',
                text: fallbackReply,
                time: getNowHHMM(),
                ...(similarProducts && similarProducts.length > 0
                  ? { similarProducts }
                  : {}),
                ...(response.image_match_mode
                  ? { imageMatchMode: response.image_match_mode }
                  : {}),
              }
            : msg,
        ),
      );
      return fallbackReply;
    } catch (error) {
      const parsedErr = extractSubmissionError(
        error,
        'تعذر التواصل مع المنسّق الذكي حاليًا، يرجى المحاولة مرة أخرى.',
      );
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingId
            ? {
                id: createMessageId('err'),
                kind: 'assistant_error',
                text: parsedErr.message,
                time: getNowHHMM(),
                retryPayload: payload,
              }
            : msg,
        ),
      );
      return null;
    }
  }

  async function handleSendMessage(
    rawMessage: string,
    overrides?: {
      lockedIds?: number[];
      excludedIds?: number[];
      imageFile?: File | null;
      imagePreview?: string | null;
      voiceMode?: boolean;
    },
  ): Promise<string | null> {
    const fileToSend = overrides?.imageFile ?? pendingImageFile;
    const previewToShow = overrides?.imagePreview ?? pendingImagePreview;
    const trimmed =
      rawMessage.trim() || (fileToSend ? 'أريد تنسيقًا مستوحى من هذه الصورة' : '');
    if (!trimmed || chatMutation.isPending) {
      return null;
    }

    const latestContext = contextRef.current;
    const latestMessages = messagesRef.current;
    const latestSessionId = sessionIdRef.current;

    setInputText('');
    setPendingImageFile(null);
    setPendingImagePreview(null);
    setSwapState(null);
    setVoiceNotice(null);

    if (!isAuthenticated && !activeGuestId) {
      const newGuestId = `guest-${Date.now()}`;
      setActiveGuestId(newGuestId);
      setGuestSessions((prev) => [
        {
          id: newGuestId,
          title: trimmed.slice(0, 36),
          preview: trimmed.slice(0, 50),
          updated_at: new Date().toISOString(),
          context: latestContext,
          messages: [],
          suggestedReplies: [],
          budgetOptions: [],
          lockedProductIds: [],
          excludedProductIds: [],
        },
        ...prev,
      ]);
    }

    const activeLockedIds = overrides?.lockedIds ?? lockedProductIdsRef.current;
    const activeExcludedIds =
      overrides?.excludedIds ?? excludedProductIdsRef.current;
    const activePlan = (() => {
      for (let i = latestMessages.length - 1; i >= 0; i -= 1) {
        const entry = latestMessages[i];
        if (entry.kind === 'assistant_plan') {
          return entry.plan;
        }
      }
      return null;
    })();
    const currentPlanItems = activePlan ? mapPlanToCurrentItems(activePlan) : [];

    const historySnapshot = serializeHistory(latestMessages);
    const userMsgId = createMessageId('user');
    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        kind: 'user',
        text: trimmed,
        time: getNowHHMM(),
        imagePreviewUrl: previewToShow,
      },
    ]);

    const contextPayload: CoordinatorChatContext = {
      ...(latestContext.occasion ? { occasion: latestContext.occasion } : {}),
      ...(latestContext.budget ? { budget: latestContext.budget } : {}),
      currency: latestContext.currency,
      ...(latestContext.preferences.length > 0
        ? { preferences: latestContext.preferences }
        : {}),
      ...(!locationClearedByUser && effectiveGovernorateId > 0
        ? { governorate_id: effectiveGovernorateId }
        : {}),
      ...(!locationClearedByUser && effectiveDistrictId > 0
        ? { district_id: effectiveDistrictId }
        : {}),
      ...(!locationClearedByUser && selectedGovName
        ? { governorate_name: selectedGovName }
        : {}),
      ...(!locationClearedByUser && selectedDistName
        ? { district_name: selectedDistName }
        : {}),
      ...(locationClearedByUser ? { clear_location: true } : {}),
      single_store_preferred: latestContext.singleStorePreferred,
      price_mode: latestContext.priceMode,
      ...(activeLockedIds.length > 0
        ? { locked_product_ids: activeLockedIds }
        : {}),
      ...(activeExcludedIds.length > 0
        ? { excluded_product_ids: activeExcludedIds }
        : {}),
      ...(currentPlanItems.length > 0
        ? { current_plan_items: currentPlanItems }
        : {}),
    };

    const payload: CoordinatorChatPayload = {
      ...(latestSessionId !== null ? { session_id: latestSessionId } : {}),
      message: trimmed,
      history: historySnapshot,
      context: contextPayload,
      ...(latestContext.currency ? { currency: latestContext.currency } : {}),
      ...(activeLockedIds.length > 0
        ? { locked_product_ids: activeLockedIds }
        : {}),
      ...(activeExcludedIds.length > 0
        ? { excluded_product_ids: activeExcludedIds }
        : {}),
      ...(fileToSend ? { inspiration_image: fileToSend } : {}),
      ...(overrides?.voiceMode ? { voice_mode: true } : {}),
      ...(locationClearedByUser
        ? { clear_location: true }
        : {
            ...(effectiveGovernorateId > 0
              ? { governorate_id: effectiveGovernorateId }
              : {}),
            ...(effectiveDistrictId > 0
              ? { district_id: effectiveDistrictId }
              : {}),
          }),
    };

    return executeChatRequest(payload);
  }

  // عند القدوم من بطاقات الرئيسية (/coordinator?occasion=... أو q=...) أرسل الطلب الأول تلقائيًا إلى /chat
  useEffect(() => {
    const initialPrompt = buildInitialPromptText(initialOccasion, initialMessage);
    if (!initialPrompt || initialAutoSentRef.current) {
      return;
    }
    initialAutoSentRef.current = true;
    void handleSendMessage(initialPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleComposerSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void handleSendMessage(inputText);
  }

  function handleResetConversation() {
    setSessionId(null);
    setActiveGuestId(null);
    if (user?.id) {
      try {
        localStorage.removeItem(getUserActiveSessionKey(user.id));
      } catch {
        // ignore
      }
    }
    try {
      localStorage.removeItem(GUEST_ACTIVE_SESSION_KEY);
    } catch {
      // ignore
    }
    setSwapState(null);
    setInputText('');
    setPendingImageFile(null);
    setPendingImagePreview(null);
    setIsLocationOpen(false);
    setLocationClearedByUser(false);
    setSuggestedReplies([]);
    setBudgetOptions([]);
    setLockedProductIds([]);
    setExcludedProductIds([]);
    setSavedBundleMsgIds({});
    setCopiedBundleMsgIds({});
    setContext(getDefaultContext(''));
    setMessages([]);
    setIsSidebarDrawerOpen(false);
  }

  function handleImageFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPendingImageFile(file);
    const preview =
      typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : null;
    setPendingImagePreview(preview);
  }

  async function handleToggleVoiceDictation() {
    setVoiceNotice(null);

    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
      setIsRecording(false);
      return;
    }

    // 1) Try MediaRecorder → POST /api/v1/coordinator/transcribe
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        audioChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(audioChunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          setIsRecording(false);
          if (blob.size > 0) {
            void transcribeMutation
              .mutateAsync(blob)
              .then((res) => {
                if (res.text?.trim()) {
                  setInputText((prev) =>
                    prev ? `${prev} ${res.text.trim()}` : res.text.trim(),
                  );
                }
              })
              .catch(() => {
                setVoiceNotice(
                  'تعذر تحويل التسجيل الصوتي عبر الخادم، يمكنك استخدام الكتابة أو المحاولة مجددًا.',
                );
              });
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setIsRecording(true);
        return;
      } catch {
        // fallback to Web Speech API
      }
    }

    // 2) Fallback: Web Speech API
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (RecognitionCtor) {
      const recognition = new RecognitionCtor();
      recognition.lang = 'ar-YE';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        if (transcript.trim()) {
          setInputText((prev) =>
            prev ? `${prev} ${transcript.trim()}` : transcript.trim(),
          );
        }
      };
      recognition.onerror = () => {
        setIsRecording(false);
        setVoiceNotice('تعذر التقاط الصوت من الميكروفون.');
      };
      recognition.onend = () => {
        setIsRecording(false);
      };
      recognitionRef.current = recognition;
      recognition.start();
      setIsRecording(true);
      return;
    }

    setVoiceNotice('متصفحك لا يدعم التسجيل الصوتي حاليًا.');
  }

  function stopBargeInMonitor() {
    if (bargeInIntervalRef.current !== null) {
      window.clearInterval(bargeInIntervalRef.current);
      bargeInIntervalRef.current = null;
    }
    if (bargeInStreamRef.current) {
      bargeInStreamRef.current.getTracks().forEach((track) => track.stop());
      bargeInStreamRef.current = null;
    }
    if (bargeInContextRef.current) {
      void bargeInContextRef.current.close().catch(() => {});
      bargeInContextRef.current = null;
    }
  }

  function handleInterruptSpeaking() {
    stopBargeInMonitor();
    stopSpeakingAudio();
    setSpeakingMsgId(null);
    if (liveCallActiveRef.current) {
      startLiveCallTurnRef.current();
    }
  }

  function startBargeInMonitor() {
    stopBargeInMonitor();
    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === 'undefined'
    ) {
      return;
    }

    void navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (!liveCallActiveRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        bargeInStreamRef.current = stream;
        const audioCtx = new AudioContext();
        bargeInContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.fftSize);
        const startedAt = Date.now();
        let loudFrames = 0;

        bargeInIntervalRef.current = window.setInterval(() => {
          if (!liveCallActiveRef.current) {
            stopBargeInMonitor();
            return;
          }
          // مهلة قصيرة (500ms) لتجنّب التقاط بداية صوت السماعة نفسه
          if (Date.now() - startedAt < 500) return;

          analyser.getByteTimeDomainData(dataArray);
          let sumSquares = 0;
          for (let i = 0; i < dataArray.length; i += 1) {
            const normalized = (dataArray[i] - 128) / 128;
            sumSquares += normalized * normalized;
          }
          const rms = Math.sqrt(sumSquares / dataArray.length);
          if (rms > 0.085) {
            loudFrames += 1;
            if (loudFrames >= 2) {
              handleInterruptSpeaking();
            }
          } else {
            loudFrames = 0;
          }
        }, 90);
      })
      .catch(() => {
        // تعذر فتح المايكروفون للمقاطعة التلقائية — يبقى زر «إيقاف الرد» متاحًا
      });
  }

  function stopLiveCall() {
    liveCallActiveRef.current = false;
    setLiveCallOpen(false);
    setLiveCallPhase('idle');
    stopBargeInMonitor();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    stopSpeakingAudio();
    setSpeakingMsgId(null);
  }

  function startLiveCallTurn() {
    if (!liveCallActiveRef.current) return;
    stopBargeInMonitor();
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      setVoiceNotice(
        'المكالمة الصوتية الحية تتطلب متصفحًا يدعم التعرف على الكلام (مثل Chrome أو Edge).',
      );
      stopLiveCall();
      return;
    }

    setLiveCallPhase('listening');

    const recognition = new RecognitionCtor();
    recognition.lang = 'ar-SA';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const spoken = (event.results?.[0]?.[0]?.transcript ?? '').trim();
      if (!spoken || !liveCallActiveRef.current) return;
      setLiveCallPhase('analyzing');

      void handleSendMessageRef.current(spoken, { voiceMode: true }).then(
        (replyText) => {
          if (!liveCallActiveRef.current) return;
          if (replyText) {
            setLiveCallPhase('speaking');
            startBargeInMonitor();
            speakArabicText(replyText, undefined, () => {
              stopBargeInMonitor();
              if (liveCallActiveRef.current) {
                startLiveCallTurnRef.current();
              }
            });
          } else {
            startLiveCallTurnRef.current();
          }
        },
      );
    };

    recognition.onerror = () => {
      if (liveCallActiveRef.current) {
        setLiveCallPhase('idle');
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setLiveCallPhase('idle');
    }
  }

  function handleStartLiveCall() {
    setVoiceNotice(null);
    liveCallActiveRef.current = true;
    setLiveCallOpen(true);
    startLiveCallTurnRef.current();
  }

  useEffect(() => {
    sessionIdRef.current = sessionId;
    messagesRef.current = messages;
    contextRef.current = context;
    lockedProductIdsRef.current = lockedProductIds;
    excludedProductIdsRef.current = excludedProductIds;
    handleSendMessageRef.current = handleSendMessage;
    startLiveCallTurnRef.current = startLiveCallTurn;
  });

  useEffect(() => {
    return () => {
      liveCallActiveRef.current = false;
      stopBargeInMonitor();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopSpeakingAudio();
    };
  }, []);

  function handleToggleLockProduct(productId: number) {
    setLockedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId],
    );
  }

  function handleExcludeProduct(item: CoordinatorPlanItem) {
    const productId = item.product.id;
    const nextLocked = lockedProductIds.filter((id) => id !== productId);
    const nextExcluded = excludedProductIds.includes(productId)
      ? excludedProductIds
      : [...excludedProductIds, productId];

    setLockedProductIds(nextLocked);
    setExcludedProductIds(nextExcluded);

    void handleSendMessage(
      `بدّل هذا الصنف (${item.product.name}) وأعد التنسيق بدونه`,
      {
        lockedIds: nextLocked,
        excludedIds: nextExcluded,
      },
    );
  }

  async function handleSaveBundleToFavorites(
    messageId: string,
    plan: CoordinatorPlanResponse,
  ) {
    for (const item of plan.items) {
      if (!isFavorited(item.product.id)) {
        await toggleFavorite(item.product);
      }
    }
    setSavedBundleMsgIds((prev) => ({ ...prev, [messageId]: true }));
  }

  async function handleCopyBundleSummary(
    messageId: string,
    plan: CoordinatorPlanResponse,
  ) {
    const summaryText = buildBundleShareSummary(plan);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summaryText);
      }
      setCopiedBundleMsgIds((prev) => ({ ...prev, [messageId]: true }));
      window.setTimeout(() => {
        setCopiedBundleMsgIds((prev) => ({ ...prev, [messageId]: false }));
      }, 2500);
    } catch {
      setCopiedBundleMsgIds((prev) => ({ ...prev, [messageId]: false }));
    }
  }

  async function handleOpenSavedSession(targetId: number) {
    setSessionsError(null);
    try {
      const detail = await openSessionMutation.mutateAsync(targetId);
      hydrateFromServerSession(detail);
      setIsSidebarDrawerOpen(false);
    } catch (err) {
      setSessionsError(
        extractSubmissionError(err, 'تعذر فتح التنسيق السابق حاليًا.').message,
      );
    }
  }

  function handleOpenGuestSession(record: GuestSessionRecord) {
    setActiveGuestId(record.id);
    try {
      localStorage.setItem(GUEST_ACTIVE_SESSION_KEY, record.id);
    } catch {
      // ignore
    }
    setContext(record.context);
    setMessages(record.messages);
    setSuggestedReplies(record.suggestedReplies ?? []);
    setBudgetOptions(record.budgetOptions ?? []);
    setLockedProductIds(record.lockedProductIds ?? []);
    setExcludedProductIds(record.excludedProductIds ?? []);
    setIsSidebarDrawerOpen(false);
  }

  function handleDeleteGuestSession(guestId: string) {
    setGuestSessions((prev) => {
      const next = prev.filter((s) => s.id !== guestId);
      saveGuestSessions(next);
      return next;
    });
    if (activeGuestId === guestId) {
      handleResetConversation();
    }
  }

  async function handleRequestSwap(
    messageId: string,
    plan: CoordinatorPlanResponse,
    slotIndex: number,
    item: CoordinatorPlanItem,
  ) {
    const availableBudget =
      (Number(plan.remaining_budget) || 0) + (Number(item.effective_price) || 0);

    setSwapState({
      messageId,
      slotIndex,
      item,
      alternatives: [],
      error: null,
    });

    try {
      const response = await swapMutation.mutateAsync({
        slot_key: item.slot_key,
        target_product_id: item.product.id,
        ...(item.product.category_id
          ? { category_id: item.product.category_id }
          : {}),
        remaining_budget: String(Math.max(0, availableBudget)),
        currency: plan.currency,
        ...(effectiveGovernorateId > 0
          ? { governorate_id: effectiveGovernorateId }
          : {}),
        ...(effectiveDistrictId > 0 ? { district_id: effectiveDistrictId } : {}),
        excluded_product_ids: Array.from(
          new Set([
            ...excludedProductIds,
            ...plan.items.map((entry) => entry.product.id),
          ]),
        ),
      });

      setSwapState({
        messageId,
        slotIndex,
        item,
        alternatives: response.alternatives.slice(0, 3),
        error: null,
      });
    } catch (error) {
      const parsedErr = extractSubmissionError(
        error,
        'تعذر جلب بدائل لهذا العنصر حاليًا.',
      );
      setSwapState({
        messageId,
        slotIndex,
        item,
        alternatives: [],
        error: parsedErr.message,
      });
    }
  }

  function handleChooseAlternative(alternative: CoordinatorSwapAlternative) {
    if (!swapState) return;
    const { messageId, slotIndex, item } = swapState;

    setMessages((prev) => {
      const updated = prev.map((msg) => {
        if (msg.id !== messageId || msg.kind !== 'assistant_plan') {
          return msg;
        }
        return {
          ...msg,
          plan: recalculatePlanAfterSwap(msg.plan, slotIndex, alternative),
        };
      });

      return [
        ...updated,
        {
          id: createMessageId('swap-confirm'),
          kind: 'assistant_text',
          subtle: true,
          text: `تم استبدال «${item.product.name}» بالبديل «${alternative.product.name}» ضمن الميزانية المتبقية.`,
          time: getNowHHMM(),
        },
      ];
    });

    setSwapState(null);
  }

  function handleCycleCurrency() {
    setContext((prev) => ({
      ...prev,
      currency:
        prev.currency === null
          ? 'YER'
          : prev.currency === 'YER'
            ? 'SAR'
            : null,
    }));
  }

  const activeSwapPlan = swapState
    ? messages.find(
        (m): m is Extract<ChatMessage, { kind: 'assistant_plan' }> =>
          m.id === swapState.messageId && m.kind === 'assistant_plan',
      )?.plan
    : null;

  const swapCurrencyLabel = activeSwapPlan
    ? formatCurrencyArabic(activeSwapPlan.currency)
    : formatCurrencyArabic(context.currency ?? 'YER');

  const locationSummary = locationClearedByUser
    ? ''
    : selectedDistName
      ? `${selectedGovName} - ${selectedDistName}`
      : selectedGovName;

  const serverSessions = useMemo(
    () => sessionsQuery.data ?? [],
    [sessionsQuery.data],
  );

  const activeChatTitle = useMemo(() => {
    if (isAuthenticated && sessionId !== null) {
      const found = serverSessions.find(
        (s) => String(s.id) === String(sessionId),
      );
      if (found?.title) return found.title;
      if (found?.occasion) return found.occasion;
    }
    if (!isAuthenticated && activeGuestId) {
      const found = guestSessions.find((g) => g.id === activeGuestId);
      if (found?.title && found.title !== 'محادثة جديدة') return found.title;
    }
    if (context.occasion) return context.occasion;
    const firstUserMsg = messages.find((m) => m.kind === 'user');
    if (firstUserMsg && firstUserMsg.kind === 'user') {
      return firstUserMsg.text.slice(0, 36);
    }
    return 'المنسّق الذكي — نتاج AI';
  }, [
    isAuthenticated,
    sessionId,
    serverSessions,
    activeGuestId,
    guestSessions,
    context.occasion,
    messages,
  ]);

  function handleCopyMessageText(msgId: string, text: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedTextMsgId(msgId);
    window.setTimeout(() => {
      setCopiedTextMsgId((prev) => (prev === msgId ? null : prev));
    }, 1800);
  }

  return (
    <div className="nataj-coord-outer">
      <div className="nataj-coord-outer-leaf is-right" aria-hidden="true">
        <BannerLeaves side="right" />
      </div>
      <div className="nataj-coord-outer-leaf is-left" aria-hidden="true">
        <BannerLeaves side="left" />
      </div>

      <div className="nataj-coord-window">
        {/* Right Sessions Sidebar (Desktop) & Slide-over Drawer (Mobile) */}
        <aside
          className={`nataj-coord-sidebar${isSidebarDrawerOpen ? ' is-open' : ''}`}
          aria-label="سجل المحادثات والتنسيقات السابقة"
        >
          <div className="nataj-coord-sidebar-top">
            <button
              type="button"
              className="nataj-coord-sidebar-new-btn"
              onClick={() => {
                setIsPlusMenuOpen(false);
                handleResetConversation();
              }}
            >
              <span className="nataj-coord-new-plus-ring" aria-hidden="true">
                +
              </span>
              <span>محادثة جديدة</span>
            </button>

            <button
              type="button"
              className="nataj-coord-sidebar-close-mobile"
              aria-label="إغلاق قائمة المحادثات"
              onClick={() => setIsSidebarDrawerOpen(false)}
            >
              <CloseIcon size={18} />
            </button>
          </div>

          {sessionsError ? (
            <p className="nataj-coord-sidebar-error" role="alert">
              {sessionsError}
            </p>
          ) : null}

          <div className="nataj-coord-sidebar-list">
            {isAuthenticated ? (
              sessionsQuery.isPending ? (
                <p className="nataj-coord-sidebar-empty">
                  جارٍ تحميل التنسيقات...
                </p>
              ) : serverSessions.length === 0 ? (
                <p className="nataj-coord-sidebar-empty">
                  لا توجد محادثات محفوظة بعد. ابدأ تنسيقك الأول الآن!
                </p>
              ) : (
                serverSessions.map((sess) => {
                  const isCurrent =
                    sessionId !== null && String(sessionId) === String(sess.id);
                  const label =
                    sess.title || sess.occasion || `تنسيق #${sess.id}`;
                  const subtitle = sess.budget
                    ? `${formatNumericAmount(sess.budget)} ${sess.currency ? formatShortCurrency(sess.currency) : ''}`
                    : sess.updated_at
                      ? formatSessionDate(sess.updated_at)
                      : 'محادثة جارية';
                  return (
                    <div
                      key={sess.id}
                      className={`nataj-coord-sidebar-item${isCurrent ? ' is-current' : ''}`}
                    >
                      <button
                        type="button"
                        className="nataj-coord-sidebar-item-main"
                        disabled={openSessionMutation.isPending}
                        onClick={() => {
                          setIsPlusMenuOpen(false);
                          void handleOpenSavedSession(sess.id);
                        }}
                      >
                        <span
                          className="nataj-coord-sidebar-bubble-icon"
                          aria-hidden="true"
                        >
                          <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                          </svg>
                        </span>
                        <span className="nataj-coord-sidebar-item-text">
                          <span className="nataj-coord-sidebar-item-title">
                            {label}
                          </span>
                          <span className="nataj-coord-sidebar-item-meta">
                            {subtitle}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="nataj-coord-sidebar-del"
                        aria-label={`حذف ${label}`}
                        disabled={deleteSessionMutation.isPending}
                        onClick={() => deleteSessionMutation.mutate(sess.id)}
                      >
                        <TrashIcon size={14} />
                      </button>
                    </div>
                  );
                })
              )
            ) : guestSessions.length === 0 ? (
              <p className="nataj-coord-sidebar-empty">
                تُحفظ محادثاتك تلقائيًا على هذا الجهاز.
              </p>
            ) : (
              guestSessions.map((gs) => {
                const isCurrent = activeGuestId === gs.id;
                return (
                  <div
                    key={gs.id}
                    className={`nataj-coord-sidebar-item${isCurrent ? ' is-current' : ''}`}
                  >
                    <button
                      type="button"
                      className="nataj-coord-sidebar-item-main"
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        handleOpenGuestSession(gs);
                      }}
                    >
                      <span
                        className="nataj-coord-sidebar-bubble-icon"
                        aria-hidden="true"
                      >
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                        </svg>
                      </span>
                      <span className="nataj-coord-sidebar-item-text">
                        <span className="nataj-coord-sidebar-item-title">
                          {gs.title}
                        </span>
                        <span className="nataj-coord-sidebar-item-meta">
                          {gs.preview || formatSessionDate(gs.updated_at)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nataj-coord-sidebar-del"
                      aria-label={`حذف ${gs.title}`}
                      onClick={() => handleDeleteGuestSession(gs.id)}
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {liveCallOpen ? (
            <div className="nataj-coord-sidebar-live-status" role="status">
              <span
                className="nataj-coord-sidebar-wave-icon"
                aria-hidden="true"
              >
                <span />
                <span />
                <span />
                <span />
                <span />
              </span>
              <div className="nataj-coord-sidebar-live-copy">
                <strong>
                  {liveCallPhase === 'listening'
                    ? 'جاري التحدث...'
                    : liveCallPhase === 'analyzing'
                      ? 'جاري التحليل...'
                      : liveCallPhase === 'speaking'
                        ? 'المنسّق يرد الآن...'
                        : 'المكالمة جاهزة'}
                </strong>
                <span>
                  {liveCallPhase === 'listening'
                    ? 'استمع إليك الآن'
                    : liveCallPhase === 'speaking'
                      ? 'استمع للرد الصوتي'
                      : 'اضغط للتحدث مجددًا'}
                </span>
                <small>محادثة صوتية حية</small>
              </div>
            </div>
          ) : null}
        </aside>

        {isSidebarDrawerOpen ? (
          <div
            className="nataj-coord-sidebar-backdrop"
            role="presentation"
            onClick={() => setIsSidebarDrawerOpen(false)}
          />
        ) : null}

        {/* Left Main Coordinator Stage */}
        <div className="nataj-coord-main">
          {/* Minimal Top Header Bar */}
          <header className="nataj-coord-topbar">
            <div className="nataj-coord-topbar-right">
              <button
                type="button"
                className="nataj-coord-mobile-menu-btn"
                aria-label="عرض المحادثات السابقة"
                onClick={() => setIsSidebarDrawerOpen(true)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </svg>
              </button>
            </div>

            <div className="nataj-coord-topbar-center">
              {activeChatTitle === 'المنسّق الذكي — نتاج AI' ? (
                <h1 className="nataj-coord-topbar-title">
                  المنسّق الذكي — نتاج AI
                </h1>
              ) : (
                <>
                  <h1 className="visually-hidden">المنسّق الذكي — نتاج AI</h1>
                  <span className="nataj-coord-topbar-title">
                    {activeChatTitle}
                  </span>
                </>
              )}
            </div>

            <div className="nataj-coord-topbar-left">
              <button
                type="button"
                className="nataj-coord-back-circle"
                aria-label={liveCallOpen ? 'العودة للمحادثة النصية' : 'رجوع'}
                title={liveCallOpen ? 'العودة للمحادثة النصية' : 'رجوع'}
                onClick={() => {
                  if (liveCallOpen) {
                    stopLiveCall();
                  } else {
                    navigate(-1);
                  }
                }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
            </div>
          </header>

          {/* Main Body: Live Call Mode OR Empty Welcome Mode OR Active Chat Feed */}
          {liveCallOpen ? (
            <main
              className="nataj-coord-live-stage"
              role="status"
              aria-label="مكالمة صوتية حية مع المنسّق الذكي"
            >
              <div className="nataj-live-status-pill">
                <span
                  className={`nataj-live-status-dot is-${liveCallPhase}`}
                  aria-hidden="true"
                />
                <span>
                  {liveCallPhase === 'listening'
                    ? 'جاري الاستماع...'
                    : liveCallPhase === 'analyzing'
                      ? 'جاري التحليل...'
                      : liveCallPhase === 'speaking'
                        ? 'يتحدث الآن...'
                        : 'المكالمة جاهزة — اضغط للتحدث'}
                </span>
              </div>

              <div
                className={`nataj-live-orb-wrap is-${liveCallPhase}`}
                aria-hidden="true"
              >
                <div className="nataj-live-wave-bars">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>

                <div className="nataj-live-rings">
                  <div className="nataj-live-ring is-outer" />
                  <div className="nataj-live-ring is-mid" />
                  <div className="nataj-live-ring is-inner">
                    <NatajRobotMascot />
                  </div>
                </div>

                <div className="nataj-live-wave-bars">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>

              <div className="nataj-live-stage-controls">
                {liveCallPhase === 'speaking' ? (
                  <button
                    type="button"
                    className="nataj-live-stop-reply-btn"
                    onClick={handleInterruptSpeaking}
                  >
                    <span aria-hidden="true">⏹</span>
                    <span>إيقاف الرد</span>
                  </button>
                ) : null}

                {liveCallPhase === 'idle' ? (
                  <button
                    type="button"
                    className="nataj-olive-pill"
                    onClick={() => startLiveCallTurnRef.current()}
                  >
                    تحدث مجددًا
                  </button>
                ) : null}

                <button
                  type="button"
                  className="nataj-live-end-circle"
                  aria-label="إنهاء المكالمة الصوتية"
                  title="إنهاء المكالمة الصوتية"
                  onClick={stopLiveCall}
                >
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </main>
          ) : (
            <>
              <main
                className="nataj-coord-chat-stage"
                aria-label="محادثة المُنسّق الذكي للمناسبات"
              >
                {messages.length === 0 ? (
                  <div className="nataj-coord-empty-stage">
                    <div className="nataj-coord-empty-avatar" aria-hidden="true">
                      <NatajRobotMascot />
                    </div>
                    <h2 className="nataj-coord-empty-heading">
                      كيف يمكنني مساعدتك؟
                    </h2>
                  </div>
                ) : (
                  <div className="nataj-coord-chat-feed" aria-live="polite">
                    {messages.map((msg) => {
                      if (msg.kind === 'user') {
                        return (
                          <div key={msg.id} className="nataj-chat-row is-user">
                            <div
                              className="nataj-chat-user-avatar"
                              aria-hidden="true"
                            >
                              <svg
                                width="22"
                                height="22"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                              >
                                <circle cx="12" cy="8" r="4" />
                                <path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                              </svg>
                            </div>
                            <div className="nataj-chat-col is-user">
                              <article className="nataj-chat-bubble is-user">
                                {msg.imagePreviewUrl ? (
                                  <img
                                    src={msg.imagePreviewUrl}
                                    alt="صورة إلهام مرفقة"
                                    className="nataj-chat-user-thumb"
                                  />
                                ) : null}
                                <p className="nataj-chat-text">{msg.text}</p>
                              </article>
                              <div className="nataj-chat-meta-under is-user">
                                <button
                                  type="button"
                                  className="nataj-chat-copy-mini"
                                  aria-label="نسخ الرسالة"
                                  title={
                                    copiedTextMsgId === msg.id
                                      ? 'تم النسخ'
                                      : 'نسخ'
                                  }
                                  onClick={() =>
                                    handleCopyMessageText(msg.id, msg.text)
                                  }
                                >
                                  {copiedTextMsgId === msg.id ? (
                                    <span aria-hidden="true">✓</span>
                                  ) : (
                                    <svg
                                      width="13"
                                      height="13"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                    >
                                      <rect
                                        x="9"
                                        y="9"
                                        width="13"
                                        height="13"
                                        rx="2"
                                      />
                                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                    </svg>
                                  )}
                                </button>
                                <span className="nataj-chat-time">
                                  {msg.time}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (msg.kind === 'assistant_text') {
                        const isSpeaking = speakingMsgId === msg.id;
                        return (
                          <div
                            key={msg.id}
                            className="nataj-chat-row is-assistant"
                          >
                            <div className="nataj-chat-col is-assistant">
                              <article
                                className={`nataj-chat-bubble is-assistant${msg.subtle ? ' is-confirmation' : ''}`}
                              >
                                <p className="nataj-chat-text">{msg.text}</p>
                              </article>

                              {msg.similarProducts &&
                              msg.similarProducts.length > 0 ? (
                                <div
                                  className="nataj-coord-similar-grid"
                                  aria-label="المنتجات الشبيهة بالصورة"
                                >
                                  {msg.similarProducts.map((prod) => {
                                    const imgUrl =
                                      prod.primary_thumbnail ||
                                      prod.primary_image ||
                                      '/images/hero-banner.jpg';
                                    const shortCur = formatShortCurrency(
                                      prod.currency,
                                    );
                                    return (
                                      <article
                                        key={prod.id}
                                        className="nataj-coord-similar-card"
                                      >
                                        <div className="nataj-coord-similar-media">
                                          <Link
                                            to={`/products/${prod.id}`}
                                            state={{
                                              backTo: `${location.pathname}${location.search}`,
                                            }}
                                          >
                                            <img src={imgUrl} alt={prod.name} />
                                          </Link>
                                          {typeof prod.similarity_score ===
                                          'number' ? (
                                            <span className="nataj-product-badge is-match">
                                              تطابق{' '}
                                              {Math.round(
                                                prod.similarity_score <= 1
                                                  ? prod.similarity_score * 100
                                                  : prod.similarity_score,
                                              )}
                                              %
                                            </span>
                                          ) : null}
                                        </div>
                                        <div className="nataj-coord-similar-body">
                                          <h3 className="nataj-coord-item-title">
                                            <Link
                                              to={`/products/${prod.id}`}
                                              state={{
                                                backTo: `${location.pathname}${location.search}`,
                                              }}
                                            >
                                              {prod.name}
                                            </Link>
                                          </h3>
                                          <span className="nataj-coord-store-link">
                                            <StoreIcon size={13} />
                                            <span>{prod.store_name}</span>
                                            {prod.store_is_verified ? (
                                              <VerifiedBadgeIcon size={13} />
                                            ) : null}
                                          </span>
                                          <strong className="nataj-coord-effective-price">
                                            {formatNumericAmount(prod.price)}{' '}
                                            {shortCur}
                                          </strong>
                                          <div className="nataj-coord-item-actions">
                                            <Link
                                              to={`/products/${prod.id}`}
                                              state={{
                                                backTo: `${location.pathname}${location.search}`,
                                              }}
                                              className="nataj-coord-card-btn"
                                            >
                                              عرض المنتج
                                            </Link>
                                            <button
                                              type="button"
                                              className="nataj-coord-card-btn"
                                              disabled={
                                                prod.availability_status ===
                                                  'out_of_stock' ||
                                                prod.availability_status ===
                                                  'archived' ||
                                                prod.quantity <= 0
                                              }
                                              onClick={() => {
                                                void addToCart(prod, 1).then(
                                                  () => {
                                                    const key = `sim-${prod.id}`;
                                                    setAddedToCartIds((prev) => ({
                                                      ...prev,
                                                      [key]: true,
                                                    }));
                                                    window.setTimeout(() => {
                                                      setAddedToCartIds((prev) => ({
                                                        ...prev,
                                                        [key]: false,
                                                      }));
                                                    }, 1800);
                                                  },
                                                );
                                              }}
                                            >
                                              {addedToCartIds[`sim-${prod.id}`]
                                                ? 'تمت الإضافة ✓'
                                                : 'أضف للسلة'}
                                            </button>
                                          </div>
                                        </div>
                                      </article>
                                    );
                                  })}
                                </div>
                              ) : null}
                              <div className="nataj-chat-meta-under is-assistant">
                                <button
                                  type="button"
                                  className="nataj-chat-copy-mini"
                                  aria-label="نسخ الرد"
                                  title={
                                    copiedTextMsgId === msg.id
                                      ? 'تم النسخ'
                                      : 'نسخ'
                                  }
                                  onClick={() =>
                                    handleCopyMessageText(msg.id, msg.text)
                                  }
                                >
                                  {copiedTextMsgId === msg.id ? (
                                    <span aria-hidden="true">✓</span>
                                  ) : (
                                    <svg
                                      width="13"
                                      height="13"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                    >
                                      <rect
                                        x="9"
                                        y="9"
                                        width="13"
                                        height="13"
                                        rx="2"
                                      />
                                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                    </svg>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className={`nataj-chat-listen-btn${isSpeaking ? ' is-speaking' : ''}`}
                                  aria-label={
                                    isSpeaking ? 'إيقاف الاستماع' : 'استماع للرد'
                                  }
                                  title={
                                    isSpeaking
                                      ? 'إيقاف الاستماع'
                                      : 'استماع للرد صوتيًا'
                                  }
                                  onClick={() =>
                                    speakArabicText(msg.text, msg.id)
                                  }
                                >
                                  <span aria-hidden="true">
                                    {isSpeaking ? '⏹️' : '🔊'}
                                  </span>
                                </button>
                                <span className="nataj-chat-time">
                                  {msg.time}
                                </span>
                              </div>
                            </div>
                            <div
                              className="nataj-chat-bot-avatar"
                              aria-hidden="true"
                            >
                              <NatajRobotMascot compact />
                            </div>
                          </div>
                        );
                      }

                      if (msg.kind === 'assistant_loading') {
                        return (
                          <div
                            key={msg.id}
                            className="nataj-chat-row is-assistant"
                          >
                            <div className="nataj-chat-col is-assistant">
                              <article
                                className="nataj-chat-bubble is-assistant is-loading"
                                role="status"
                              >
                                <div className="nataj-chat-loading-line">
                                  <span>{msg.text}</span>
                                  <span
                                    className="nataj-chat-spinner"
                                    aria-hidden="true"
                                  />
                                </div>
                              </article>
                              <div className="nataj-chat-meta-under is-assistant">
                                <span className="nataj-chat-time">
                                  {msg.time}
                                </span>
                              </div>
                            </div>
                            <div
                              className="nataj-chat-bot-avatar"
                              aria-hidden="true"
                            >
                              <NatajRobotMascot compact />
                            </div>
                          </div>
                        );
                      }

                      if (msg.kind === 'assistant_error') {
                        return (
                          <div
                            key={msg.id}
                            className="nataj-chat-row is-assistant"
                          >
                            <div className="nataj-chat-col is-assistant">
                              <article
                                className="nataj-chat-bubble is-assistant is-error"
                                role="alert"
                              >
                                <p className="nataj-chat-text">{msg.text}</p>
                                <div className="nataj-chat-error-footer">
                                  <button
                                    type="button"
                                    className="btn-secondary nataj-chat-retry-btn"
                                    disabled={chatMutation.isPending}
                                    onClick={() =>
                                      void executeChatRequest(msg.retryPayload)
                                    }
                                  >
                                    إعادة المحاولة
                                  </button>
                                  <span className="nataj-chat-time">
                                    {msg.time}
                                  </span>
                                </div>
                              </article>
                            </div>
                            <div
                              className="nataj-chat-bot-avatar"
                              aria-hidden="true"
                            >
                              <NatajRobotMascot compact />
                            </div>
                          </div>
                        );
                      }

                      // assistant_plan
                      const { plan, reply } = msg;
                      const shortCur = formatShortCurrency(plan.currency);
                      const totalSavingsNum = Number(plan.total_savings) || 0;
                      const allInFavorites =
                        plan.items.length > 0 &&
                        plan.items.every((entry) =>
                          isFavorited(entry.product.id),
                        );
                      const bundleSaved = Boolean(
                        savedBundleMsgIds[msg.id] || allInFavorites,
                      );
                      const bundleCopied = Boolean(copiedBundleMsgIds[msg.id]);
                      const isSpeakingPlan = speakingMsgId === msg.id;

                      return (
                        <div
                          key={msg.id}
                          className="nataj-chat-row is-assistant is-plan-row"
                        >
                          <article className="nataj-chat-bubble is-assistant is-plan">
                            <div className="nataj-plan-header">
                              <div className="nataj-plan-header-top">
                                <h2>{reply || 'تم تجهيز باقة رائعة لك!'}</h2>
                                <button
                                  type="button"
                                  className={`nataj-chat-listen-btn${isSpeakingPlan ? ' is-speaking' : ''}`}
                                  aria-label="استماع لملخص الباقة"
                                  onClick={() =>
                                    speakArabicText(
                                      `${reply || ''} ${plan.summary || ''}`.trim(),
                                      msg.id,
                                    )
                                  }
                                >
                                  <span aria-hidden="true">
                                    {isSpeakingPlan ? '⏹️' : '🔊'}
                                  </span>
                                </button>
                              </div>
                              {plan.summary && plan.summary !== reply ? (
                                <p className="nataj-plan-summary-copy">
                                  {plan.summary}
                                </p>
                              ) : null}
                            </div>

                            <div className="nataj-plan-metrics-bar">
                              <div className="nataj-plan-metric">
                                <span
                                  className="nataj-metric-icon"
                                  aria-hidden="true"
                                >
                                  💰
                                </span>
                                <span className="nataj-metric-label">
                                  الإجمالي:
                                </span>
                                <strong>
                                  {formatNumericAmount(plan.total_price)}{' '}
                                  {shortCur}
                                </strong>
                              </div>

                              <div
                                className={`nataj-plan-metric${plan.within_budget ? '' : ' is-over-budget'}`}
                              >
                                <span
                                  className="nataj-metric-icon"
                                  aria-hidden="true"
                                >
                                  👛
                                </span>
                                <span className="nataj-metric-label">
                                  المتبقي:
                                </span>
                                <strong>
                                  {formatNumericAmount(plan.remaining_budget)}{' '}
                                  {shortCur}
                                </strong>
                              </div>

                              <div className="nataj-plan-metric is-savings">
                                <span
                                  className="nataj-metric-icon"
                                  aria-hidden="true"
                                >
                                  🎁
                                </span>
                                <span className="nataj-metric-label">
                                  التوفير:
                                </span>
                                <strong>
                                  {totalSavingsNum > 0
                                    ? `${formatNumericAmount(plan.total_savings)} ${shortCur}`
                                    : `0 ${shortCur}`}
                                </strong>
                              </div>

                              <div className="nataj-plan-metric">
                                <span
                                  className="nataj-metric-icon"
                                  aria-hidden="true"
                                >
                                  👥
                                </span>
                                <span className="nataj-metric-label">
                                  أسر قريبة:
                                </span>
                                <strong>{plan.stores_count}</strong>
                              </div>
                            </div>

                            {plan.items.length === 0 ? (
                              <div
                                className="nataj-coord-unfilled-box"
                                role="status"
                              >
                                لم يتم العثور على أصناف مناسبة ضمن الميزانية
                                الحالية. جرّب كتابة ميزانية أعلى قليلًا أو تعديل
                                تفاصيل الطلب في المحادثة.
                              </div>
                            ) : (
                              <div className="nataj-coord-items-grid">
                                {plan.items.map((item, index) => {
                                  const geoMeta =
                                    GEO_PRIORITY_META[item.geo_priority] ??
                                    GEO_PRIORITY_META.other;
                                  const fav = isFavorited(item.product.id);
                                  const isLocked = lockedProductIds.includes(
                                    item.product.id,
                                  );
                                  const storeLink = item.product.store_username
                                    ? `/stores/@${item.product.store_username.replace(/^@/, '')}`
                                    : `/stores/${item.product.store_id}`;
                                  const imgUrl =
                                    item.product.primary_thumbnail ||
                                    item.product.primary_image ||
                                    '/images/hero-banner.jpg';

                                  return (
                                    <article
                                      key={`${item.slot_key}-${item.product.id}`}
                                      className={`nataj-coord-item-card${isLocked ? ' is-locked' : ''}`}
                                    >
                                      <div className="nataj-coord-card-slot-bar">
                                        <span className="nataj-coord-slot-pill">
                                          {item.slot_label}
                                        </span>
                                        {isLocked ? (
                                          <span className="nataj-coord-locked-tag">
                                            🔒 مثبّت
                                          </span>
                                        ) : null}
                                      </div>

                                      <div className="nataj-coord-item-media">
                                        <Link
                                          to={`/products/${item.product.id}`}
                                          state={{
                                            backTo: `${location.pathname}${location.search}`,
                                          }}
                                        >
                                          <img
                                            src={imgUrl}
                                            alt={item.product.name}
                                          />
                                        </Link>

                                        {item.has_active_offer ? (
                                          <span className="nataj-product-badge is-offer">
                                            عرض خاص
                                          </span>
                                        ) : null}

                                        <button
                                          type="button"
                                          className={`nataj-fav-heart-btn${fav ? ' is-active' : ''}`}
                                          aria-label={
                                            fav
                                              ? 'إزالة من المفضلة'
                                              : 'إضافة إلى المفضلة'
                                          }
                                          aria-pressed={fav}
                                          onClick={() =>
                                            void toggleFavorite(item.product)
                                          }
                                        >
                                          <HeartIcon size={18} filled={fav} />
                                        </button>
                                      </div>

                                      <div className="nataj-coord-item-body">
                                        <h3 className="nataj-coord-item-title">
                                          <Link
                                            to={`/products/${item.product.id}`}
                                            state={{
                                              backTo: `${location.pathname}${location.search}`,
                                            }}
                                          >
                                            {item.product.name}
                                          </Link>
                                        </h3>

                                        {item.match_reason ? (
                                          <p className="nataj-coord-match-reason">
                                            {item.match_reason}
                                          </p>
                                        ) : null}

                                        <div className="nataj-coord-price-box">
                                          <strong className="nataj-coord-effective-price">
                                            {formatNumericAmount(
                                              item.effective_price,
                                            )}{' '}
                                            {shortCur}
                                          </strong>
                                          {item.has_active_offer ? (
                                            <span className="nataj-fav-old-price">
                                              {formatNumericAmount(
                                                item.original_price,
                                              )}{' '}
                                              {shortCur}
                                            </span>
                                          ) : null}
                                          {Number(item.savings) > 0 ? (
                                            <span className="nataj-coord-saving-chip">
                                              <TagIcon size={12} />
                                              <span>
                                                توفير{' '}
                                                {formatNumericAmount(
                                                  item.savings,
                                                )}
                                              </span>
                                            </span>
                                          ) : null}
                                        </div>

                                        <div className="nataj-coord-item-meta">
                                          <Link
                                            to={storeLink}
                                            state={{
                                              backTo: `${location.pathname}${location.search}`,
                                            }}
                                            className="nataj-coord-store-link"
                                          >
                                            <StoreIcon size={13} />
                                            <span>
                                              {item.product.store_name}
                                            </span>
                                            {item.product.store_is_verified ? (
                                              <span
                                                className="nataj-verified-inline"
                                                title="متجر موثق"
                                              >
                                                <VerifiedBadgeIcon size={13} />
                                              </span>
                                            ) : null}
                                          </Link>
                                          <span
                                            className={`nataj-coord-geo-pill ${geoMeta.className}`}
                                          >
                                            <PinIcon size={11} />
                                            <span>{geoMeta.label}</span>
                                          </span>
                                        </div>

                                        <div className="nataj-coord-item-actions">
                                          <button
                                            type="button"
                                            className="nataj-coord-card-btn"
                                            disabled={swapMutation.isPending}
                                            onClick={() =>
                                              void handleRequestSwap(
                                                msg.id,
                                                plan,
                                                index,
                                                item,
                                              )
                                            }
                                          >
                                            <span aria-hidden="true">⇄</span>
                                            <span>استبدل بديل</span>
                                          </button>
                                          <Link
                                            to={`/products/${item.product.id}`}
                                            state={{
                                              backTo: `${location.pathname}${location.search}`,
                                            }}
                                            className="nataj-coord-card-btn"
                                          >
                                            <span aria-hidden="true">👁</span>
                                            <span>عرض المنتج</span>
                                          </Link>
                                          <button
                                            type="button"
                                            className={`nataj-coord-card-btn${isLocked ? ' is-locked-active' : ''}`}
                                            aria-pressed={isLocked}
                                            aria-label={
                                              isLocked
                                                ? `إلغاء تثبيت ${item.product.name}`
                                                : `تثبيت ${item.product.name}`
                                            }
                                            onClick={() =>
                                              handleToggleLockProduct(
                                                item.product.id,
                                              )
                                            }
                                          >
                                            <span aria-hidden="true">🔒</span>
                                            <span>
                                              {isLocked ? 'مثبّت' : 'تثبيت'}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            className="nataj-coord-card-btn is-exclude-btn"
                                            disabled={chatMutation.isPending}
                                            aria-label={`استبعاد ${item.product.name}`}
                                            onClick={() =>
                                              handleExcludeProduct(item)
                                            }
                                          >
                                            <span aria-hidden="true">❌</span>
                                            <span>استبعاد</span>
                                          </button>
                                        </div>
                                      </div>
                                    </article>
                                  );
                                })}
                              </div>
                            )}

                            {plan.unfilled_slots.length > 0 ? (
                              <div
                                className="nataj-coord-unfilled-box"
                                role="status"
                              >
                                <strong>فئات لم تكتمل في هذه الباقة:</strong>
                                <ul>
                                  {plan.unfilled_slots.map((slot) => (
                                    <li key={slot.slot_key}>
                                      <strong>{slot.slot_label}:</strong>{' '}
                                      {slot.reason}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}

                            <div className="nataj-coord-order-footer">
                              {plan.items.length > 0 ? (
                                <>
                                  <button
                                    type="button"
                                    className={`nataj-coord-save-fav-btn${bundleSaved ? ' is-saved' : ''}`}
                                    onClick={() =>
                                      void handleSaveBundleToFavorites(
                                        msg.id,
                                        plan,
                                      )
                                    }
                                  >
                                    <HeartIcon size={16} filled={bundleSaved} />
                                    <span>
                                      {bundleSaved
                                        ? 'تم حفظ الباقة في المفضلة'
                                        : 'حفظ الباقة في المفضلة'}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    className="nataj-coord-copy-btn"
                                    onClick={() =>
                                      void handleCopyBundleSummary(msg.id, plan)
                                    }
                                  >
                                    <ShareIcon size={15} />
                                    <span>
                                      {bundleCopied
                                        ? 'تم نسخ ملخص الباقة ✓'
                                        : 'نسخ / مشاركة ملخص الباقة'}
                                    </span>
                                  </button>
                                </>
                              ) : null}

                              <button
                                type="button"
                                className="nataj-coord-save-fav-btn"
                                disabled={plan.items.length === 0}
                                onClick={() => {
                                  void Promise.all(
                                    plan.items.map((entry) =>
                                      addToCart(entry.product, 1),
                                    ),
                                  ).then(() => {
                                    const key = `plan-${msg.id}`;
                                    setAddedToCartIds((prev) => ({
                                      ...prev,
                                      [key]: true,
                                    }));
                                  });
                                }}
                              >
                                <CartIcon size={16} />
                                <span>
                                  {addedToCartIds[`plan-${msg.id}`]
                                    ? 'تمت إضافة الباقة للسلة ✓'
                                    : 'إضافة للطلب'}
                                </span>
                              </button>
                              <span className="nataj-chat-time nataj-plan-time">
                                {msg.time}
                              </span>
                            </div>
                          </article>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>
                )}

                {budgetOptions.length > 0 ? (
                  <div
                    className="nataj-coord-budget-options"
                    role="group"
                    aria-label="خيارات الميزانية المقترحة"
                  >
                    {budgetOptions.map((opt) => {
                      const curLabel = opt.currency
                        ? formatShortCurrency(opt.currency)
                        : context.currency
                          ? formatShortCurrency(context.currency)
                          : '';
                      const promptText =
                        opt.prompt ||
                        `اعتمد خيار ${opt.label} بميزانية ${opt.budget} ${curLabel}`.trim();
                      return (
                        <button
                          key={`${opt.label}-${opt.budget}`}
                          type="button"
                          className="nataj-budget-option-card"
                          disabled={chatMutation.isPending}
                          onClick={() => void handleSendMessage(promptText)}
                        >
                          <strong>{opt.label}</strong>
                          <span>
                            {formatNumericAmount(opt.budget)} {curLabel}
                          </span>
                          {opt.description ? (
                            <small>{opt.description}</small>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {suggestedReplies.length > 0 ? (
                  <div
                    className="nataj-coord-suggested-replies"
                    role="group"
                    aria-label="اقتراحات المنسّق الذكية"
                  >
                    {suggestedReplies.map((reply) => (
                      <button
                        key={reply}
                        type="button"
                        className="nataj-suggested-reply-pill"
                        disabled={chatMutation.isPending}
                        onClick={() => void handleSendMessage(reply)}
                      >
                        <span>{reply}</span>
                        <span
                          className="nataj-suggested-reply-arrow"
                          aria-hidden="true"
                        >
                          ↪
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </main>

              {/* Bottom Minimalist Composer Dock */}
              <footer className="nataj-coord-composer-dock">
                {voiceNotice ? (
                  <p className="nataj-voice-notice" role="status">
                    {voiceNotice}
                  </p>
                ) : null}

                {/* Subtle active chips row (shown only when Location / Currency / Image is set) */}
                {locationSummary || context.currency || pendingImageFile ? (
                  <div className="nataj-coord-active-tags">
                    {locationSummary ? (
                      <button
                        type="button"
                        className="nataj-coord-active-tag"
                        onClick={() => {
                          setIsPlusMenuOpen(false);
                          setIsLocationOpen((prev) => !prev);
                        }}
                      >
                        <PinIcon size={13} />
                        <span>{locationSummary}</span>
                      </button>
                    ) : null}

                    {context.currency ? (
                      <button
                        type="button"
                        className="nataj-coord-active-tag"
                        onClick={handleCycleCurrency}
                      >
                        {context.currency === 'YER' ? (
                          <YemenFlagIcon />
                        ) : (
                          <SaudiFlagIcon />
                        )}
                        <span>
                          {context.currency === 'YER'
                            ? 'ريال يمني (ر.ي)'
                            : 'ريال سعودي (ر.س)'}
                        </span>
                      </button>
                    ) : null}

                    {pendingImageFile ? (
                      <div className="nataj-pending-image-chip">
                        {pendingImagePreview ? (
                          <img
                            src={pendingImagePreview}
                            alt={pendingImageFile.name}
                          />
                        ) : null}
                        <span>{pendingImageFile.name}</span>
                        <button
                          type="button"
                          aria-label="إزالة صورة الإلهام"
                          onClick={() => {
                            setPendingImageFile(null);
                            setPendingImagePreview(null);
                          }}
                        >
                          <CloseIcon size={14} />
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Location Picker Popover */}
                {isLocationOpen ? (
                  <div
                    className="nataj-chat-location-popover"
                    role="region"
                    aria-label="اختيار المحافظة والمديرية"
                  >
                    <div className="nataj-chat-location-popover-head">
                      <strong>تحديد المنطقة الجغرافية (اختياري)</strong>
                      <button
                        type="button"
                        className="nataj-inline-modal-close"
                        aria-label="إغلاق قائمة المنطقة"
                        onClick={() => setIsLocationOpen(false)}
                      >
                        <CloseIcon size={16} />
                      </button>
                    </div>
                    <div className="nataj-coord-row-2">
                      <LocationFields
                        governorateId={effectiveGovernorateId}
                        districtId={effectiveDistrictId}
                        disabled={chatMutation.isPending}
                        onGovernorateChange={(nextGov) => {
                          setLocationClearedByUser(nextGov === 0);
                          setContext((prev) => ({
                            ...prev,
                            governorateId: nextGov,
                            districtId: 0,
                            governorateName: '',
                            districtName: '',
                          }));
                        }}
                        onDistrictChange={(nextDist) => {
                          if (nextDist > 0) {
                            setLocationClearedByUser(false);
                          }
                          setContext((prev) => ({
                            ...prev,
                            districtId: nextDist,
                            districtName: '',
                          }));
                        }}
                      />
                    </div>
                    <div className="nataj-chat-location-popover-actions">
                      <button
                        type="button"
                        className="nataj-outline-pill"
                        onClick={() => {
                          setLocationClearedByUser(true);
                          setContext((prev) => ({
                            ...prev,
                            governorateId: 0,
                            districtId: 0,
                            governorateName: '',
                            districtName: '',
                          }));
                          setIsLocationOpen(false);
                        }}
                      >
                        مسح المنطقة
                      </button>
                      <button
                        type="button"
                        className="nataj-olive-pill"
                        onClick={() => setIsLocationOpen(false)}
                      >
                        حفظ المنطقة
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Plus (+) Popup Menu: Upload Image, Location, Currency */}
                {isPlusMenuOpen ? (
                  <div
                    className="nataj-coord-plus-popover"
                    role="menu"
                    aria-label="خيارات إضافية للمحادثة"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className="nataj-coord-plus-item"
                      disabled={chatMutation.isPending}
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        imageInputRef.current?.click();
                      }}
                    >
                      <span className="nataj-coord-plus-icon">
                        <CameraIcon size={17} />
                      </span>
                      <span>رفع صورة إلهام</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="nataj-coord-plus-item"
                      aria-label="اختيار المنطقة الجغرافية"
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        setIsLocationOpen((prev) => !prev);
                      }}
                    >
                      <span className="nataj-coord-plus-icon">
                        <PinIcon size={17} />
                      </span>
                      <span>
                        الموقع{locationSummary ? `: ${locationSummary}` : ''}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="nataj-coord-plus-item"
                      aria-label="تبديل العملة السريعة"
                      onClick={handleCycleCurrency}
                    >
                      <span className="nataj-coord-plus-icon">
                        {context.currency === 'YER' ? (
                          <YemenFlagIcon />
                        ) : context.currency === 'SAR' ? (
                          <SaudiFlagIcon />
                        ) : (
                          <span aria-hidden="true">💱</span>
                        )}
                      </span>
                      <span>
                        {context.currency === 'YER'
                          ? 'العملة: ريال يمني (ر.ي)'
                          : context.currency === 'SAR'
                            ? 'العملة: ريال سعودي (ر.س)'
                            : 'العملة: تلقائي'}
                      </span>
                    </button>
                  </div>
                ) : null}

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="visually-hidden"
                  aria-label="اختيار صورة إلهام"
                  onChange={handleImageFileChange}
                />

                <form
                  className="nataj-coord-composer-bar"
                  onSubmit={(event) => {
                    setIsPlusMenuOpen(false);
                    handleComposerSubmit(event);
                  }}
                  noValidate
                >
                  {/* 1) Circular + button on the right */}
                  <button
                    type="button"
                    className={`nataj-composer-plus-btn${isPlusMenuOpen ? ' is-open' : ''}`}
                    aria-label="خيارات إضافية"
                    aria-expanded={isPlusMenuOpen}
                    title="الموقع، العملة، أو رفع صورة"
                    onClick={() => {
                      setIsLocationOpen(false);
                      setIsPlusMenuOpen((prev) => !prev);
                    }}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    >
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                  </button>

                  {/* 2) White rounded pill input with Mic (right) + Input (center) + Live Waveform (left) */}
                  <div className="nataj-composer-pill-wrap">
                    <button
                      type="button"
                      className={`nataj-composer-inner-btn${isRecording ? ' is-recording' : ''}`}
                      aria-label={
                        isRecording ? 'إيقاف التسجيل الصوتي' : 'إملاء صوتي'
                      }
                      title={
                        isRecording
                          ? 'إيقاف التسجيل الصوتي'
                          : 'إملاء صوتي بالعربية'
                      }
                      disabled={
                        chatMutation.isPending || transcribeMutation.isPending
                      }
                      onClick={() => void handleToggleVoiceDictation()}
                    >
                      {isRecording ? (
                        <svg
                          width="18"
                          height="18"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                        >
                          <rect x="6" y="6" width="12" height="12" rx="2" />
                        </svg>
                      ) : (
                        <svg
                          width="19"
                          height="19"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" y1="19" x2="12" y2="23" />
                          <line x1="8" y1="23" x2="16" y2="23" />
                        </svg>
                      )}
                    </button>

                    <input
                      type="text"
                      className="nataj-composer-input"
                      aria-label="رسالتك إلى المنسّق الذكي"
                      placeholder="اكتب رسالتك هنا..."
                      value={inputText}
                      disabled={chatMutation.isPending}
                      onChange={(event) => setInputText(event.target.value)}
                    />

                    <button
                      type="button"
                      className="nataj-composer-inner-btn is-wave"
                      aria-label="مكالمة صوتية حية"
                      title="بدء محادثة صوتية حية"
                      onClick={() => {
                        setIsPlusMenuOpen(false);
                        setIsLocationOpen(false);
                        handleStartLiveCall();
                      }}
                    >
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      >
                        <line x1="4" y1="10" x2="4" y2="14" />
                        <line x1="8" y1="7" x2="8" y2="17" />
                        <line x1="12" y1="4" x2="12" y2="20" />
                        <line x1="16" y1="7" x2="16" y2="17" />
                        <line x1="20" y1="10" x2="20" y2="14" />
                      </svg>
                    </button>
                  </div>

                  {/* 3) Circular olive-green Send button on the far left */}
                  <button
                    type="submit"
                    className="nataj-composer-send-circle"
                    aria-label="إرسال"
                    title="إرسال"
                    disabled={
                      chatMutation.isPending ||
                      (!inputText.trim() && !pendingImageFile)
                    }
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                    </svg>
                  </button>
                </form>
              </footer>
            </>
          )}
        </div>
      </div>

      {/* Swap Modal */}
      {swapState ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setSwapState(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="coord-swap-heading"
            className="nataj-inline-modal nataj-coord-swap-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="coord-swap-heading">
                بدائل مقترحة لـ «{swapState.item.slot_label}»
              </h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق"
                onClick={() => setSwapState(null)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {swapMutation.isPending ? (
              <p className="nataj-coord-swap-status">
                جارٍ البحث عن أفضل البدائل المناسبة للميزانية...
              </p>
            ) : swapState.error ? (
              <div className="nataj-coord-error-box" role="alert">
                <span>{swapState.error}</span>
                {activeSwapPlan ? (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      void handleRequestSwap(
                        swapState.messageId,
                        activeSwapPlan,
                        swapState.slotIndex,
                        swapState.item,
                      )
                    }
                  >
                    إعادة المحاولة
                  </button>
                ) : null}
              </div>
            ) : swapState.alternatives.length === 0 ? (
              <p className="nataj-coord-swap-status">
                لا توجد بدائل إضافية مناسبة ضمن الميزانية المتبقية حاليًا.
              </p>
            ) : (
              <div className="nataj-coord-swap-list">
                {swapState.alternatives.map((alt) => {
                  const geoMeta =
                    GEO_PRIORITY_META[alt.geo_priority] ??
                    GEO_PRIORITY_META.other;
                  const altImg =
                    alt.product.primary_thumbnail ||
                    alt.product.primary_image ||
                    '/images/hero-banner.jpg';

                  return (
                    <article
                      key={alt.product.id}
                      className="nataj-coord-swap-card"
                    >
                      <img src={altImg} alt={alt.product.name} />
                      <div className="nataj-coord-swap-info">
                        <strong>{alt.product.name}</strong>
                        <span className="nataj-coord-swap-store">
                          {alt.product.store_name} • {geoMeta.label}
                        </span>
                        <span className="nataj-coord-swap-reason">
                          {alt.match_reason}
                        </span>
                        <strong className="nataj-coord-effective-price">
                          {formatNumericAmount(alt.effective_price)}{' '}
                          {swapCurrencyLabel}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className="nataj-olive-pill"
                        onClick={() => handleChooseAlternative(alt)}
                      >
                        اختيار هذا البديل
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
