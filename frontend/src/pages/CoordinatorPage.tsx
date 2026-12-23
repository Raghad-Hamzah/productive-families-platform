import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { useFavorites } from '../app/useFavorites';
import {
  CloseIcon,
  HeartIcon,
  LockIcon,
  PinIcon,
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
  swapCoordinatorItem,
} from '../services/coordinatorService';
import {
  getDistrictsByGovernorate,
  getGovernorates,
} from '../services/locationsService';
import type { Currency } from '../types/common';
import type {
  CoordinatorChatContext,
  CoordinatorChatHistoryItem,
  CoordinatorChatPayload,
  CoordinatorCurrentPlanItem,
  CoordinatorPlanItem,
  CoordinatorPlanResponse,
  CoordinatorPriceMode,
  CoordinatorSessionDetail,
  CoordinatorSwapAlternative,
  GeoPriority,
} from '../types/coordinator';
import { extractSubmissionError } from '../utils/formErrors';
import './catalogPages.css';
import './coordinatorPage.css';

const QUICK_CHIPS: Array<{ label: string; icon: string; prompt: string }> = [
  { label: 'خطوبة', icon: '💍', prompt: 'أريد تنسيق حفلة خطوبة' },
  { label: 'هدية لشخص مميز', icon: '🎁', prompt: 'أريد هدية لشخص مميز' },
  {
    label: 'ضيافة ورق عنب ومعمول',
    icon: '🌿',
    prompt: 'ضيافة ورق عنب ومعمول',
  },
  { label: 'حفلة تخرج', icon: '🎓', prompt: 'أريد تنسيق حفلة تخرج' },
  { label: 'مناسبة أخرى', icon: '✨', prompt: 'أريد تنسيق مناسبة خاصة' },
];

const GEO_PRIORITY_META: Record<
  GeoPriority,
  { label: string; className: string }
> = {
  same_district: { label: 'نفس المديرية', className: 'is-same-district' },
  same_governorate: { label: 'نفس المحافظة', className: 'is-same-governorate' },
  other: { label: 'منطقة مجاورة', className: 'is-other-area' },
};

const MAX_HISTORY_MESSAGES = 16;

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

function isValidPriceMode(value: unknown): value is CoordinatorPriceMode {
  return value === 'balanced' || value === 'cheaper' || value === 'premium';
}

type ChatMessage =
  | {
      id: string;
      kind: 'user';
      text: string;
      time: string;
    }
  | {
      id: string;
      kind: 'assistant_text';
      text: string;
      time: string;
      subtle?: boolean;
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
  const { profile, isAuthenticated } = useAuth();
  const { isFavorited, toggleFavorite } = useFavorites();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const routeState = (location.state as CoordinatorLocationState) ?? null;

  const initialOccasion =
    searchParams.get('occasion') ?? routeState?.occasion ?? '';
  const initialMessage =
    searchParams.get('q') ??
    searchParams.get('message') ??
    routeState?.message ??
    '';

  const [sessionId, setSessionId] = useState<number | string | null>(null);
  const [context, setContext] = useState<LocalChatContext>(() => ({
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
  }));

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>([]);
  const [lockedProductIds, setLockedProductIds] = useState<number[]>([]);
  const [excludedProductIds, setExcludedProductIds] = useState<number[]>([]);
  const [savedBundleMsgIds, setSavedBundleMsgIds] = useState<
    Record<string, boolean>
  >({});

  const [inputText, setInputText] = useState('');
  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const [locationClearedByUser, setLocationClearedByUser] = useState(false);
  const [isSessionsOpen, setIsSessionsOpen] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  const [swapState, setSwapState] = useState<{
    messageId: string;
    slotIndex: number;
    item: CoordinatorPlanItem;
    alternatives: CoordinatorSwapAlternative[];
    error: string | null;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const initialAutoSentRef = useRef(false);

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
    enabled: isAuthenticated && isSessionsOpen,
    retry: false,
  });

  const chatMutation = useMutation({
    mutationFn: chatCoordinator,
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

  const latestPlan = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg.kind === 'assistant_plan') {
        return msg.plan;
      }
    }
    return null;
  }, [messages]);

  const selectedGovName =
    context.governorateName ||
    governoratesQuery.data?.find((g) => g.id === effectiveGovernorateId)?.name ||
    '';
  const selectedDistName =
    context.districtName ||
    districtsQuery.data?.find((d) => d.id === effectiveDistrictId)?.name ||
    '';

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

  async function executeChatRequest(payload: CoordinatorChatPayload) {
    const loadingId = createMessageId('loading');
    const startTime = getNowHHMM();
    setSuggestedReplies([]);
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
        if (isAuthenticated) {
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

      const replyText =
        typeof response.reply === 'string' && response.reply.trim()
          ? response.reply.trim()
          : '';

      if (response.action === 'plan' && response.plan) {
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
      } else {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === loadingId
              ? {
                  id: createMessageId('reply'),
                  kind: 'assistant_text',
                  text:
                    replyText ||
                    'مرحبًا بك! أخبرني بمناسبتك وميزانيتك وسأنسّق لك أفضل باقة من الأسر القريبة.',
                  time: getNowHHMM(),
                }
              : msg,
          ),
        );
      }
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
    }
  }

  async function handleSendMessage(
    rawMessage: string,
    overrides?: {
      lockedIds?: number[];
      excludedIds?: number[];
    },
  ) {
    const trimmed = rawMessage.trim();
    if (!trimmed || chatMutation.isPending) {
      return;
    }

    setInputText('');
    setSwapState(null);

    const activeLockedIds = overrides?.lockedIds ?? lockedProductIds;
    const activeExcludedIds = overrides?.excludedIds ?? excludedProductIds;
    const currentPlanItems = latestPlan ? mapPlanToCurrentItems(latestPlan) : [];

    const historySnapshot = serializeHistory(messages);
    const userMsgId = createMessageId('user');
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, kind: 'user', text: trimmed, time: getNowHHMM() },
    ]);

    const contextPayload: CoordinatorChatContext = {
      ...(context.occasion ? { occasion: context.occasion } : {}),
      ...(context.budget ? { budget: context.budget } : {}),
      currency: context.currency,
      ...(context.preferences.length > 0
        ? { preferences: context.preferences }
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
      single_store_preferred: context.singleStorePreferred,
      price_mode: context.priceMode,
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
      ...(sessionId !== null ? { session_id: sessionId } : {}),
      message: trimmed,
      history: historySnapshot,
      context: contextPayload,
      ...(context.currency ? { currency: context.currency } : {}),
      ...(activeLockedIds.length > 0
        ? { locked_product_ids: activeLockedIds }
        : {}),
      ...(activeExcludedIds.length > 0
        ? { excluded_product_ids: activeExcludedIds }
        : {}),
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

    await executeChatRequest(payload);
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
    setSwapState(null);
    setInputText('');
    setIsLocationOpen(false);
    setLocationClearedByUser(false);
    setSuggestedReplies([]);
    setLockedProductIds([]);
    setExcludedProductIds([]);
    setSavedBundleMsgIds({});
    setContext({
      occasion: '',
      budget: '',
      currency: null,
      preferences: [],
      governorateId: 0,
      districtId: 0,
      governorateName: '',
      districtName: '',
      singleStorePreferred: false,
      priceMode: 'balanced',
    });
    setMessages([]);
  }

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

  async function handleOpenSavedSession(targetId: number) {
    setSessionsError(null);
    try {
      const detail = await openSessionMutation.mutateAsync(targetId);
      setSessionId(detail.id);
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
      setMessages(hydrateSessionMessages(detail));
      setIsSessionsOpen(false);
    } catch (err) {
      setSessionsError(
        extractSubmissionError(err, 'تعذر فتح التنسيق السابق حاليًا.').message,
      );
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

  return (
    <div className="nataj-coord-page-shell">
      {/* Top Olive-Sage Hero Banner with Robot Mascot & Botanical Leaves */}
      <section
        className="nataj-coord-hero-banner"
        aria-label="ترحيب المنسّق الذكي"
      >
        <BannerLeaves side="right" />
        <BannerLeaves side="left" />

        {isAuthenticated ? (
          <div className="nataj-coord-sessions-trigger-wrap">
            <button
              type="button"
              className="nataj-coord-sessions-btn"
              onClick={() => {
                setSessionsError(null);
                setIsSessionsOpen(true);
              }}
            >
              <span aria-hidden="true">🗂️</span>
              <span>تنسيقاتي السابقة</span>
            </button>
          </div>
        ) : null}

        <div className="nataj-coord-hero-inner">
          <div className="nataj-coord-hero-content">
            <div className="nataj-coord-welcome-card">
              <h1>
                <span className="nataj-welcome-leaf-emoji" aria-hidden="true">
                  🌿
                </span>
                <span>مرحبًا بك في المنسّق الذكي — نتاج AI</span>
              </h1>
              <p>
                أخبرني بمناسبتك، وميزانيتك، ومنطقتك، وسأنسّق لك باقة من أسر
                قريبة فورًا
              </p>
            </div>

            <div
              className="nataj-coord-hero-chips"
              role="group"
              aria-label="اقتراحات سريعة للمحادثة"
            >
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  className="nataj-coord-beige-chip"
                  disabled={chatMutation.isPending}
                  onClick={() => void handleSendMessage(chip.prompt)}
                >
                  <span className="nataj-chip-icon" aria-hidden="true">
                    {chip.icon}
                  </span>
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="nataj-coord-hero-mascot">
            <NatajRobotMascot />
          </div>
        </div>
      </section>

      {/* Main Chat Conversation Area */}
      <main
        className="nataj-coord-chat-stage"
        aria-label="محادثة المُنسّق الذكي للمناسبات"
      >
        <BannerLeaves side="right" />
        <BannerLeaves side="left" />

        <div className="nataj-coord-chat-feed" aria-live="polite">
          {messages.length === 0 ? (
            <div className="nataj-chat-row is-assistant">
              <article className="nataj-chat-bubble is-assistant">
                <p className="nataj-chat-text">
                  أهلًا بك! يمكنك الدردشة معي بحرية أو كتابة طلبك مباشرة مثل:{' '}
                  <strong>
                    «أريد تنسيق خطوبة بـ 50000 ريال يمني في إب الظهار»
                  </strong>{' '}
                  أو الضغط على إحدى المناسبات بالأعلى.
                </p>
              </article>
              <div className="nataj-chat-bot-avatar" aria-hidden="true">
                <NatajRobotMascot compact />
              </div>
            </div>
          ) : null}

          {messages.map((msg) => {
            if (msg.kind === 'user') {
              return (
                <div key={msg.id} className="nataj-chat-row is-user">
                  <div className="nataj-chat-user-avatar" aria-hidden="true">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="12" cy="8" r="4" />
                      <path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
                    </svg>
                  </div>
                  <article className="nataj-chat-bubble is-user">
                    <p className="nataj-chat-text">{msg.text}</p>
                    <span className="nataj-chat-time is-user-time">
                      <span>{msg.time}</span>
                      <span className="nataj-chat-checks" aria-hidden="true">
                        ✓✓
                      </span>
                    </span>
                  </article>
                </div>
              );
            }

            if (msg.kind === 'assistant_text') {
              return (
                <div key={msg.id} className="nataj-chat-row is-assistant">
                  <article
                    className={`nataj-chat-bubble is-assistant${msg.subtle ? ' is-confirmation' : ''}`}
                  >
                    <p className="nataj-chat-text">{msg.text}</p>
                    <span className="nataj-chat-time">{msg.time}</span>
                  </article>
                  <div className="nataj-chat-bot-avatar" aria-hidden="true">
                    <NatajRobotMascot compact />
                  </div>
                </div>
              );
            }

            if (msg.kind === 'assistant_loading') {
              return (
                <div key={msg.id} className="nataj-chat-row is-assistant">
                  <article
                    className="nataj-chat-bubble is-assistant is-loading"
                    role="status"
                  >
                    <div className="nataj-chat-loading-line">
                      <span>{msg.text}</span>
                      <span className="nataj-chat-spinner" aria-hidden="true" />
                    </div>
                    <span className="nataj-chat-time">{msg.time}</span>
                  </article>
                  <div className="nataj-chat-bot-avatar" aria-hidden="true">
                    <NatajRobotMascot compact />
                  </div>
                </div>
              );
            }

            if (msg.kind === 'assistant_error') {
              return (
                <div key={msg.id} className="nataj-chat-row is-assistant">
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
                        onClick={() => void executeChatRequest(msg.retryPayload)}
                      >
                        إعادة المحاولة
                      </button>
                      <span className="nataj-chat-time">{msg.time}</span>
                    </div>
                  </article>
                  <div className="nataj-chat-bot-avatar" aria-hidden="true">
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
              plan.items.every((entry) => isFavorited(entry.product.id));
            const bundleSaved = Boolean(savedBundleMsgIds[msg.id] || allInFavorites);

            return (
              <div
                key={msg.id}
                className="nataj-chat-row is-assistant is-plan-row"
              >
                <article className="nataj-chat-bubble is-assistant is-plan">
                  <div className="nataj-plan-header">
                    <h2>{reply || 'تم تجهيز باقة رائعة لك!'}</h2>
                    {plan.summary && plan.summary !== reply ? (
                      <p className="nataj-plan-summary-copy">{plan.summary}</p>
                    ) : null}
                  </div>

                  {/* Horizontal 4-Metric Bar with Dividers */}
                  <div className="nataj-plan-metrics-bar">
                    <div className="nataj-plan-metric">
                      <span className="nataj-metric-icon" aria-hidden="true">
                        💰
                      </span>
                      <span className="nataj-metric-label">الإجمالي:</span>
                      <strong>
                        {formatNumericAmount(plan.total_price)} {shortCur}
                      </strong>
                    </div>

                    <div
                      className={`nataj-plan-metric${plan.within_budget ? '' : ' is-over-budget'}`}
                    >
                      <span className="nataj-metric-icon" aria-hidden="true">
                        👛
                      </span>
                      <span className="nataj-metric-label">المتبقي:</span>
                      <strong>
                        {formatNumericAmount(plan.remaining_budget)} {shortCur}
                      </strong>
                    </div>

                    <div className="nataj-plan-metric is-savings">
                      <span className="nataj-metric-icon" aria-hidden="true">
                        🎁
                      </span>
                      <span className="nataj-metric-label">التوفير:</span>
                      <strong>
                        {totalSavingsNum > 0
                          ? `${formatNumericAmount(plan.total_savings)} ${shortCur}`
                          : `0 ${shortCur}`}
                      </strong>
                    </div>

                    <div className="nataj-plan-metric">
                      <span className="nataj-metric-icon" aria-hidden="true">
                        👥
                      </span>
                      <span className="nataj-metric-label">أسر قريبة:</span>
                      <strong>{plan.stores_count}</strong>
                    </div>
                  </div>

                  {plan.items.length === 0 ? (
                    <div className="nataj-coord-unfilled-box" role="status">
                      لم يتم العثور على أصناف مناسبة ضمن الميزانية الحالية.
                      جرّب كتابة ميزانية أعلى قليلًا أو تعديل تفاصيل الطلب في
                      المحادثة.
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
                            {/* Slot label header bar above product */}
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
                                <img src={imgUrl} alt={item.product.name} />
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
                                onClick={() => void toggleFavorite(item.product)}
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
                                  {formatNumericAmount(item.effective_price)}{' '}
                                  {shortCur}
                                </strong>
                                {item.has_active_offer ? (
                                  <span className="nataj-fav-old-price">
                                    {formatNumericAmount(item.original_price)}{' '}
                                    {shortCur}
                                  </span>
                                ) : null}
                                {Number(item.savings) > 0 ? (
                                  <span className="nataj-coord-saving-chip">
                                    <TagIcon size={12} />
                                    <span>
                                      توفير {formatNumericAmount(item.savings)}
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
                                  <span>{item.product.store_name}</span>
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
                                    handleToggleLockProduct(item.product.id)
                                  }
                                >
                                  <span aria-hidden="true">🔒</span>
                                  <span>{isLocked ? 'مثبّت' : 'تثبيت'}</span>
                                </button>
                                <button
                                  type="button"
                                  className="nataj-coord-card-btn is-exclude-btn"
                                  disabled={chatMutation.isPending}
                                  aria-label={`استبعاد ${item.product.name}`}
                                  onClick={() => handleExcludeProduct(item)}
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
                    <div className="nataj-coord-unfilled-box" role="status">
                      <strong>فئات لم تكتمل في هذه الباقة:</strong>
                      <ul>
                        {plan.unfilled_slots.map((slot) => (
                          <li key={slot.slot_key}>
                            <strong>{slot.slot_label}:</strong> {slot.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="nataj-coord-order-footer">
                    {plan.items.length > 0 ? (
                      <button
                        type="button"
                        className={`nataj-coord-save-fav-btn${bundleSaved ? ' is-saved' : ''}`}
                        onClick={() =>
                          void handleSaveBundleToFavorites(msg.id, plan)
                        }
                      >
                        <HeartIcon size={16} filled={bundleSaved} />
                        <span>
                          {bundleSaved
                            ? 'تم حفظ الباقة في المفضلة'
                            : 'حفظ الباقة في المفضلة'}
                        </span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="nataj-coord-order-disabled-btn"
                      title="يتاح إتمام الطلب الموحد في المرحلة القادمة"
                    >
                      <LockIcon size={16} />
                      <span>إضافة للطلب</span>
                    </button>
                    <span className="nataj-coord-order-hint">
                      يتاح إتمام الطلب الموحد في المرحلة القادمة
                    </span>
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
      </main>

      {/* Bottom Single-Row Chat Composer matching Mockup */}
      <footer className="nataj-coord-composer-dock">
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
                <span aria-hidden="true">✨</span>
                <span>{reply}</span>
              </button>
            ))}
          </div>
        ) : null}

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

        <form
          className="nataj-coord-composer-bar"
          onSubmit={handleComposerSubmit}
          noValidate
        >
          <button
            type="submit"
            className="nataj-composer-send-btn"
            disabled={chatMutation.isPending || !inputText.trim()}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
            </svg>
            <span>إرسال</span>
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
            className={`nataj-composer-pill-btn${context.currency ? ' is-active' : ''}`}
            aria-label="تبديل العملة السريعة"
            title="اضغط لتحديد العملة (تلقائي / ريال يمني / ريال سعودي)"
            onClick={handleCycleCurrency}
          >
            {context.currency === 'YER' ? (
              <YemenFlagIcon />
            ) : context.currency === 'SAR' ? (
              <SaudiFlagIcon />
            ) : (
              <span aria-hidden="true">💱</span>
            )}
            <span>
              {context.currency === 'YER'
                ? 'ريال يمني (ر.ي)'
                : context.currency === 'SAR'
                  ? 'ريال سعودي (ر.س)'
                  : 'العملة (تلقائي)'}
            </span>
          </button>

          <button
            type="button"
            className={`nataj-composer-pill-btn${effectiveGovernorateId > 0 ? ' is-active' : ''}`}
            aria-label="اختيار المنطقة الجغرافية"
            aria-expanded={isLocationOpen}
            onClick={() => setIsLocationOpen((prev) => !prev)}
          >
            <span className="nataj-composer-pin-icon" aria-hidden="true">
              <PinIcon size={16} />
            </span>
            <span>{locationSummary || 'الموقع'}</span>
          </button>

          <span className="nataj-composer-divider" aria-hidden="true" />

          <button
            type="button"
            className="nataj-composer-pill-btn is-new-chat"
            onClick={handleResetConversation}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <line x1="12" y1="7" x2="12" y2="13" />
              <line x1="9" y1="10" x2="15" y2="10" />
            </svg>
            <span>محادثة جديدة</span>
          </button>
        </form>
      </footer>

      {/* Saved Sessions Modal («تنسيقاتي السابقة») */}
      {isSessionsOpen ? (
        <div
          className="nataj-modal-overlay"
          role="presentation"
          onClick={() => setIsSessionsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="coord-sessions-heading"
            className="nataj-inline-modal nataj-coord-sessions-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="nataj-inline-modal-header">
              <h2 id="coord-sessions-heading">تنسيقاتي السابقة</h2>
              <button
                type="button"
                className="nataj-inline-modal-close"
                aria-label="إغلاق تنسيقاتي السابقة"
                onClick={() => setIsSessionsOpen(false)}
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {sessionsError ? (
              <div className="nataj-coord-error-box" role="alert">
                <span>{sessionsError}</span>
              </div>
            ) : null}

            {sessionsQuery.isPending ? (
              <p className="nataj-coord-swap-status">
                جارٍ تحميل تنسيقاتك السابقة...
              </p>
            ) : sessionsQuery.isError ? (
              <div className="nataj-coord-error-box" role="alert">
                <span>تعذر تحميل قائمة التنسيقات السابقة حاليًا.</span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void sessionsQuery.refetch()}
                >
                  إعادة المحاولة
                </button>
              </div>
            ) : (sessionsQuery.data?.length ?? 0) === 0 ? (
              <p className="nataj-coord-swap-status">
                لا توجد تنسيقات محفوظة بعد. ابدأ محادثة جديدة وسيتم حفظها هنا
                تلقائيًا.
              </p>
            ) : (
              <div className="nataj-coord-sessions-list">
                {(sessionsQuery.data ?? []).map((sess) => {
                  const isCurrent =
                    sessionId !== null && String(sessionId) === String(sess.id);
                  return (
                    <article
                      key={sess.id}
                      className={`nataj-coord-session-row${isCurrent ? ' is-current' : ''}`}
                    >
                      <div className="nataj-coord-session-info">
                        <strong>
                          {sess.title || sess.occasion || `تنسيق #${sess.id}`}
                        </strong>
                        <span className="nataj-coord-session-meta">
                          {sess.budget
                            ? `${formatNumericAmount(sess.budget)} ${sess.currency ? formatShortCurrency(sess.currency) : ''}`
                            : 'محادثة جارية'}
                          {sess.updated_at
                            ? ` • ${formatSessionDate(sess.updated_at)}`
                            : ''}
                        </span>
                      </div>
                      <div className="nataj-coord-session-actions">
                        <button
                          type="button"
                          className="nataj-olive-pill"
                          disabled={openSessionMutation.isPending}
                          onClick={() => void handleOpenSavedSession(sess.id)}
                        >
                          فتح
                        </button>
                        <button
                          type="button"
                          className="nataj-session-delete-btn"
                          aria-label={`حذف ${sess.title || sess.occasion || `تنسيق ${sess.id}`}`}
                          disabled={deleteSessionMutation.isPending}
                          onClick={() => deleteSessionMutation.mutate(sess.id)}
                        >
                          <TrashIcon size={16} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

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
