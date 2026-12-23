import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { LocationFields } from '../components/LocationFields';
import { formatCurrencyArabic } from '../services/catalogService';
import {
  planCoordinatorBundle,
  swapCoordinatorItem,
} from '../services/coordinatorService';
import {
  getDistrictsByGovernorate,
  getGovernorates,
} from '../services/locationsService';
import type { Currency } from '../types/common';
import type {
  CoordinatorPlanItem,
  CoordinatorPlanPayload,
  CoordinatorPlanResponse,
  CoordinatorSwapAlternative,
  GeoPriority,
} from '../types/coordinator';
import type { District, Governorate } from '../types/locations';
import { extractSubmissionError } from '../utils/formErrors';
import './catalogPages.css';
import './coordinatorPage.css';

const QUICK_PROMPTS = [
  'أريد تنسيق حفلة خطوبة',
  'أريد هدية لشخص مميز',
  'ضيافة ورق عنب ومعمول',
  'تنسيق تخرج بـ 30000 ريال يمني',
  'استقبال مولود جديد',
] as const;

const GEO_PRIORITY_META: Record<
  GeoPriority,
  { label: string; className: string }
> = {
  same_district: { label: 'نفس المديرية', className: 'is-same-district' },
  same_governorate: { label: 'نفس المحافظة', className: 'is-same-governorate' },
  other: { label: 'منطقة مجاورة', className: 'is-other-area' },
};

const OCCASION_KEYWORDS: Array<{ occasion: string; pattern: RegExp }> = [
  { occasion: 'خطوبة', pattern: /خطوب|عرس|زواج|زفاف|ملكه|ملكة/i },
  { occasion: 'تخرج', pattern: /تخرج|خريج/i },
  { occasion: 'عيد ميلاد', pattern: /ميلاد/i },
  { occasion: 'مولود', pattern: /مولود|ولاده|ولادة|استقبال/i },
  { occasion: 'هدية', pattern: /هدي|هدايا/i },
  { occasion: 'رمضان', pattern: /رمضان|فطور|سحور|عيد/i },
  { occasion: 'ضيافة', pattern: /ضياف|ورق عنب|معمول|حلويات|عزيمه|عزيمة|قهوه|قهوة/i },
];

type CoordinatorLocationState = {
  occasion?: string;
  message?: string;
} | null;

type CoordinatorChatContext = {
  occasion: string;
  messageParts: string[];
  budget: string;
  currency: Currency;
  governorateId: number;
  districtId: number;
};

type ChatMessage =
  | {
      id: string;
      kind: 'welcome';
    }
  | {
      id: string;
      kind: 'user';
      text: string;
    }
  | {
      id: string;
      kind: 'assistant_text';
      text: string;
      subtle?: boolean;
    }
  | {
      id: string;
      kind: 'assistant_loading';
      text: string;
    }
  | {
      id: string;
      kind: 'assistant_error';
      text: string;
      retryPayload: CoordinatorPlanPayload;
    }
  | {
      id: string;
      kind: 'assistant_plan';
      plan: CoordinatorPlanResponse;
    };

let nextMessageSeq = 1;
function createMessageId(prefix: string): string {
  nextMessageSeq += 1;
  return `${prefix}-${Date.now()}-${nextMessageSeq}`;
}

function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/(\d)[,،٬](\d)/g, '$1$2');
}

function normalizeArabicText(input: string): string {
  return normalizeArabicDigits(input)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractBudgetFromText(rawText: string): string | null {
  const normalized = normalizeArabicDigits(rawText);
  const currencyLinkedMatch = normalized.match(
    /(?:بـ?\s*|ميزاني(?:ة|ه)\s*|حدود\s*|إلى\s*|الى\s*)?(\d+(?:\.\d{1,2})?)\s*(?:ريال|ر\.?\s*[يس]|يمني|سعودي|yer|sar)/i,
  );
  if (currencyLinkedMatch?.[1]) {
    const val = Number(currencyLinkedMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return currencyLinkedMatch[1];
    }
  }

  const allMatches = normalized.match(/\d+(?:\.\d{1,2})?/g);
  if (!allMatches) return null;

  for (const candidate of allMatches) {
    const val = Number(candidate);
    if (Number.isFinite(val) && val > 0) {
      return candidate;
    }
  }
  return null;
}

function extractCurrencyFromText(rawText: string): Currency | null {
  const normalized = normalizeArabicText(rawText);
  if (/(?:سعودي|سعوديه|ر\.?\s*س|\bsar\b)/i.test(normalized)) {
    return 'SAR';
  }
  if (/(?:يمني|يمنيه|ر\.?\s*ي|\byer\b)/i.test(normalized)) {
    return 'YER';
  }
  return null;
}

function extractOccasionFromText(rawText: string): string | null {
  const normalized = normalizeArabicText(rawText);
  for (const entry of OCCASION_KEYWORDS) {
    if (entry.pattern.test(normalized)) {
      return entry.occasion;
    }
  }
  return null;
}

function isPureBudgetOrCurrencyMessage(rawText: string): boolean {
  const stripped = normalizeArabicText(rawText)
    .replace(/\d+(?:\.\d{1,2})?/g, ' ')
    .replace(
      /\b(ريال|يمني|يمنيه|سعودي|سعوديه|ميزانيه|الميزانيه|الميزانية|ميزانيتي|ارفع|عدل|غير|اجعل|خلي|خليها|الى|إلى|بـ|ب|في|حدود|تقريبا|تقريبًا|فقط|رس|ري|yer|sar)\b/g,
      ' ',
    )
    .replace(/[^\p{L}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.length < 3;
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

function buildInitialMessages(
  initialOccasion: string,
  initialMessage: string,
): ChatMessage[] {
  const welcomeMsg: ChatMessage = { id: 'welcome-0', kind: 'welcome' };
  const promptText = buildInitialPromptText(initialOccasion, initialMessage);
  if (!promptText) {
    return [welcomeMsg];
  }

  return [
    welcomeMsg,
    {
      id: 'initial-user-1',
      kind: 'user',
      text: promptText,
    },
    {
      id: 'initial-assistant-2',
      kind: 'assistant_text',
      text: 'جميل جدًا! لكي أنسّق لك أفضل باقة تناسب طلبك من الأسر القريبة، كم الميزانية التقريبية وبأي عملة (ريال يمني أم سعودي)؟ ويمكنك أيضًا ذكر منطقتك أو اختيارها من أيقونة الخريطة بالأسفل.',
    },
  ];
}

export function CoordinatorPage() {
  const { profile } = useAuth();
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

  const [context, setContext] = useState<CoordinatorChatContext>(() => {
    const initialPrompt = buildInitialPromptText(initialOccasion, initialMessage);
    return {
      occasion: initialOccasion.trim(),
      messageParts: initialPrompt ? [initialPrompt] : [],
      budget: '',
      currency: 'YER',
      governorateId: 0,
      districtId: 0,
    };
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    buildInitialMessages(initialOccasion, initialMessage),
  );
  const [inputText, setInputText] = useState('');
  const [isLocationOpen, setIsLocationOpen] = useState(false);

  const [swapState, setSwapState] = useState<{
    messageId: string;
    slotIndex: number;
    item: CoordinatorPlanItem;
    alternatives: CoordinatorSwapAlternative[];
    error: string | null;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const effectiveGovernorateId =
    context.governorateId || profile?.governorateId || 0;
  const effectiveDistrictId = context.districtId || profile?.districtId || 0;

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

  const planMutation = useMutation({
    mutationFn: planCoordinatorBundle,
  });

  const swapMutation = useMutation({
    mutationFn: swapCoordinatorItem,
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length]);

  const selectedGovName =
    governoratesQuery.data?.find((g) => g.id === effectiveGovernorateId)?.name ??
    '';
  const selectedDistName =
    districtsQuery.data?.find((d) => d.id === effectiveDistrictId)?.name ?? '';

  async function detectLocationInText(
    rawText: string,
    currentGovId: number,
    currentDistId: number,
  ): Promise<{ governorateId: number; districtId: number }> {
    const normalized = normalizeArabicText(rawText);
    const govs: Governorate[] = governoratesQuery.data ?? [];

    let matchedGovId = currentGovId;
    let matchedDistId = currentDistId;

    // البحث عن اسم محافظة داخل النص (ترتيب من الأطول للأقصر لتجنب التطابق الجزئي)
    const sortedGovs = [...govs].sort(
      (a, b) => normalizeArabicText(b.name).length - normalizeArabicText(a.name).length,
    );
    for (const gov of sortedGovs) {
      const govNorm = normalizeArabicText(gov.name);
      if (govNorm.length >= 2 && normalized.includes(govNorm)) {
        if (gov.id !== matchedGovId) {
          matchedGovId = gov.id;
          matchedDistId = 0;
        }
        break;
      }
    }

    if (matchedGovId > 0) {
      let districts: District[] =
        queryClient.getQueryData<District[]>(['districts', matchedGovId]) ?? [];
      if (districts.length === 0) {
        try {
          districts = await queryClient.fetchQuery({
            queryKey: ['districts', matchedGovId],
            queryFn: () => getDistrictsByGovernorate(matchedGovId),
            staleTime: 5 * 60 * 1000,
          });
        } catch {
          districts = [];
        }
      }

      const sortedDists = [...districts].sort(
        (a, b) =>
          normalizeArabicText(b.name).length - normalizeArabicText(a.name).length,
      );
      for (const dist of sortedDists) {
        const distNorm = normalizeArabicText(dist.name);
        if (distNorm.length >= 2 && normalized.includes(distNorm)) {
          matchedDistId = dist.id;
          break;
        }
      }
    }

    return { governorateId: matchedGovId, districtId: matchedDistId };
  }

  async function requestCoordinatorPlan(payload: CoordinatorPlanPayload) {
    const loadingId = createMessageId('loading');
    setMessages((prev) => [
      ...prev,
      {
        id: loadingId,
        kind: 'assistant_loading',
        text: 'جارٍ تحليل الطلب وتجميع الباقة من الأسر القريبة...',
      },
    ]);

    try {
      const result = await planMutation.mutateAsync(payload);
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingId
            ? {
                id: createMessageId('plan'),
                kind: 'assistant_plan',
                plan: result,
              }
            : msg,
        ),
      );
    } catch (error) {
      const parsedErr = extractSubmissionError(
        error,
        'تعذر تنسيق الباقة حاليًا، يرجى المحاولة مرة أخرى.',
      );
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === loadingId
            ? {
                id: createMessageId('err'),
                kind: 'assistant_error',
                text: parsedErr.message,
                retryPayload: payload,
              }
            : msg,
        ),
      );
    }
  }

  async function handleSendMessage(rawMessage: string) {
    const trimmed = rawMessage.trim();
    if (!trimmed || planMutation.isPending) {
      return;
    }

    setInputText('');
    setSwapState(null);

    const userMsgId = createMessageId('user');
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, kind: 'user', text: trimmed },
    ]);

    const detectedBudget = extractBudgetFromText(trimmed);
    const detectedCurrency = extractCurrencyFromText(trimmed);
    const detectedOccasion = extractOccasionFromText(trimmed);
    const { governorateId: nextGovId, districtId: nextDistId } =
      await detectLocationInText(
        trimmed,
        effectiveGovernorateId,
        effectiveDistrictId,
      );

    const nextCurrency: Currency = detectedCurrency ?? context.currency;
    const nextBudget = detectedBudget ?? context.budget;
    const nextOccasion = detectedOccasion ?? context.occasion;
    const nextMessageParts =
      isPureBudgetOrCurrencyMessage(trimmed) && context.messageParts.length > 0
        ? context.messageParts
        : [...context.messageParts, trimmed];

    const updatedContext: CoordinatorChatContext = {
      occasion: nextOccasion,
      messageParts: nextMessageParts,
      budget: nextBudget,
      currency: nextCurrency,
      governorateId: nextGovId,
      districtId: nextDistId,
    };

    setContext(updatedContext);

    if (!updatedContext.budget) {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('ask-budget'),
          kind: 'assistant_text',
          text: 'جميل جدًا! لكي أنسّق لك أفضل باقة تناسب طلبك، كم الميزانية التقريبية وبأي عملة (ريال يمني أم سعودي)؟',
        },
      ]);
      return;
    }

    const combinedMessage = updatedContext.messageParts.join(' — ').trim();
    if (!updatedContext.occasion && isPureBudgetOrCurrencyMessage(combinedMessage)) {
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('ask-occasion'),
          kind: 'assistant_text',
          text: `ممتاز، تم حفظ الميزانية (${formatNumericAmount(updatedContext.budget)} ${formatCurrencyArabic(updatedContext.currency)}). أخبرني الآن بنوع المناسبة أو المنتجات التي تبحث عنها لأنسّق لك الباقة فورًا!`,
        },
      ]);
      return;
    }

    const payload: CoordinatorPlanPayload = {
      ...(updatedContext.occasion ? { occasion: updatedContext.occasion } : {}),
      ...(combinedMessage ? { message: combinedMessage } : {}),
      budget: updatedContext.budget,
      currency: updatedContext.currency,
      ...(updatedContext.governorateId > 0
        ? { governorate_id: updatedContext.governorateId }
        : {}),
      ...(updatedContext.districtId > 0
        ? { district_id: updatedContext.districtId }
        : {}),
    };

    await requestCoordinatorPlan(payload);
  }

  function handleComposerSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void handleSendMessage(inputText);
  }

  function handleResetConversation() {
    setSwapState(null);
    setInputText('');
    setIsLocationOpen(false);
    setContext({
      occasion: '',
      messageParts: [],
      budget: '',
      currency: 'YER',
      governorateId: 0,
      districtId: 0,
    });
    setMessages([{ id: createMessageId('welcome'), kind: 'welcome' }]);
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
        excluded_product_ids: plan.items.map((entry) => entry.product.id),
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
        },
      ];
    });

    setSwapState(null);
  }

  const activeSwapPlan = swapState
    ? messages.find(
        (m): m is Extract<ChatMessage, { kind: 'assistant_plan' }> =>
          m.id === swapState.messageId && m.kind === 'assistant_plan',
      )?.plan
    : null;

  const swapCurrencyLabel = activeSwapPlan
    ? formatCurrencyArabic(activeSwapPlan.currency)
    : formatCurrencyArabic(context.currency);

  const locationSummary = selectedDistName
    ? `${selectedGovName} - ${selectedDistName}`
    : selectedGovName;

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container nataj-coordinator-container">
        <header className="nataj-subpage-header nataj-coord-header">
          <div className="nataj-coord-heading-copy">
            <div className="nataj-coord-title-row">
              <h1>المُنسّق الذكي — نتاج AI</h1>
              <span className="nataj-coord-ai-badge">محادثة تفاعلية</span>
            </div>
            <p>
              تحدّث بحرية عن مناسبتك وميزانيتك ومنطقتك، وسينسّق لك الذكاء باقة متكاملة من أسر منتجة قريبة
            </p>
          </div>
          <div className="nataj-coord-header-actions">
            <button
              type="button"
              className="nataj-outline-pill nataj-coord-reset-btn"
              onClick={handleResetConversation}
            >
              محادثة جديدة
            </button>
            <BackButton fallbackTo="/" label="العودة" />
          </div>
        </header>

        <section
          className="nataj-chat-shell"
          aria-label="محادثة المُنسّق الذكي للمناسبات"
        >
          <div className="nataj-chat-messages" aria-live="polite">
            {messages.map((msg) => {
              if (msg.kind === 'welcome') {
                return (
                  <div key={msg.id} className="nataj-chat-row is-assistant">
                    <div className="nataj-chat-avatar" aria-hidden="true">
                      نت
                    </div>
                    <article className="nataj-chat-bubble is-assistant is-welcome">
                      <span className="nataj-chat-sender">
                        المُنسّق الذكي — نتاج AI
                      </span>
                      <p className="nataj-chat-text">
                        أخبرني بمناسبتك، ميزانيتك، ومنطقتك، وسأنسّق لك باقة من أسر
                        قريبة فورًا — مثال: «أريد تنسيق حفلة خطوبة بـ 50000 ريال
                        يمني في إب الظهار».
                      </p>
                      <div
                        className="nataj-chat-quick-chips"
                        role="group"
                        aria-label="اقتراحات سريعة للمحادثة"
                      >
                        {QUICK_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            className="nataj-coord-chip"
                            disabled={planMutation.isPending}
                            onClick={() => void handleSendMessage(prompt)}
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </article>
                  </div>
                );
              }

              if (msg.kind === 'user') {
                return (
                  <div key={msg.id} className="nataj-chat-row is-user">
                    <article className="nataj-chat-bubble is-user">
                      <p className="nataj-chat-text">{msg.text}</p>
                    </article>
                  </div>
                );
              }

              if (msg.kind === 'assistant_text') {
                return (
                  <div key={msg.id} className="nataj-chat-row is-assistant">
                    <div className="nataj-chat-avatar" aria-hidden="true">
                      نت
                    </div>
                    <article
                      className={`nataj-chat-bubble is-assistant${msg.subtle ? ' is-confirmation' : ''}`}
                    >
                      <span className="nataj-chat-sender">
                        المُنسّق الذكي — نتاج AI
                      </span>
                      <p className="nataj-chat-text">{msg.text}</p>
                    </article>
                  </div>
                );
              }

              if (msg.kind === 'assistant_loading') {
                return (
                  <div key={msg.id} className="nataj-chat-row is-assistant">
                    <div className="nataj-chat-avatar" aria-hidden="true">
                      نت
                    </div>
                    <article
                      className="nataj-chat-bubble is-assistant is-loading"
                      role="status"
                    >
                      <span className="nataj-chat-sender">
                        المُنسّق الذكي — نتاج AI
                      </span>
                      <div className="nataj-chat-loading-line">
                        <span className="nataj-chat-dots" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                        <span>{msg.text}</span>
                      </div>
                    </article>
                  </div>
                );
              }

              if (msg.kind === 'assistant_error') {
                return (
                  <div key={msg.id} className="nataj-chat-row is-assistant">
                    <div className="nataj-chat-avatar" aria-hidden="true">
                      نت
                    </div>
                    <article
                      className="nataj-chat-bubble is-assistant is-error"
                      role="alert"
                    >
                      <span className="nataj-chat-sender">
                        المُنسّق الذكي — نتاج AI
                      </span>
                      <p className="nataj-chat-text">{msg.text}</p>
                      <button
                        type="button"
                        className="btn-secondary nataj-chat-retry-btn"
                        disabled={planMutation.isPending}
                        onClick={() => void requestCoordinatorPlan(msg.retryPayload)}
                      >
                        إعادة المحاولة
                      </button>
                    </article>
                  </div>
                );
              }

              // assistant_plan
              const { plan } = msg;
              const displayCurrency = formatCurrencyArabic(plan.currency);
              const totalSavingsNum = Number(plan.total_savings) || 0;

              return (
                <div
                  key={msg.id}
                  className="nataj-chat-row is-assistant is-plan-row"
                >
                  <div className="nataj-chat-avatar" aria-hidden="true">
                    نت
                  </div>
                  <article className="nataj-chat-bubble is-assistant is-plan">
                    <span className="nataj-chat-sender">
                      المُنسّق الذكي — نتاج AI
                    </span>

                    <div className="nataj-coord-summary-card">
                      <div className="nataj-coord-summary-head">
                        <h2>باقتك المقترحة — {plan.occasion}</h2>
                        <p>{plan.summary}</p>
                      </div>

                      <div className="nataj-coord-kpis">
                        <article className="nataj-coord-kpi">
                          <span>إجمالي الباقة</span>
                          <strong>
                            {formatNumericAmount(plan.total_price)}{' '}
                            {displayCurrency}
                          </strong>
                        </article>

                        <article
                          className={`nataj-coord-kpi${plan.within_budget ? '' : ' is-over-budget'}`}
                        >
                          <span>المتبقي من الميزانية</span>
                          <strong>
                            {formatNumericAmount(plan.remaining_budget)}{' '}
                            {displayCurrency}
                          </strong>
                        </article>

                        <article className="nataj-coord-kpi is-savings">
                          <span>التوفير من العروض</span>
                          <strong>
                            {totalSavingsNum > 0
                              ? `${formatNumericAmount(plan.total_savings)} ${displayCurrency}`
                              : `0 ${displayCurrency}`}
                          </strong>
                        </article>

                        <article className="nataj-coord-kpi">
                          <span>الأسر المنتجة القريبة</span>
                          <strong>
                            {plan.same_district_count} في مديريتك /{' '}
                            {plan.stores_count} متجر
                          </strong>
                        </article>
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
                              className="nataj-coord-item-card"
                            >
                              <div className="nataj-coord-item-media">
                                <Link to={`/products/${item.product.id}`}>
                                  <img src={imgUrl} alt={item.product.name} />
                                </Link>

                                <span className="nataj-coord-slot-badge">
                                  {item.slot_label}
                                </span>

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
                                  <HeartIcon size={19} filled={fav} />
                                </button>
                              </div>

                              <div className="nataj-coord-item-body">
                                <div className="nataj-coord-badges-line">
                                  <span
                                    className={`nataj-coord-geo-pill ${geoMeta.className}`}
                                  >
                                    <PinIcon size={13} />
                                    <span>{geoMeta.label}</span>
                                  </span>
                                </div>

                                <h3 className="nataj-coord-item-title">
                                  <Link to={`/products/${item.product.id}`}>
                                    {item.product.name}
                                  </Link>
                                </h3>

                                <Link
                                  to={storeLink}
                                  className="nataj-coord-store-link"
                                >
                                  <StoreIcon size={15} />
                                  <span>{item.product.store_name}</span>
                                  {item.product.store_is_verified ? (
                                    <span
                                      className="nataj-verified-inline"
                                      title="متجر موثق"
                                    >
                                      <VerifiedBadgeIcon size={14} />
                                    </span>
                                  ) : null}
                                </Link>

                                {item.match_reason ? (
                                  <p className="nataj-coord-match-reason">
                                    {item.match_reason}
                                  </p>
                                ) : null}

                                <div className="nataj-coord-price-box">
                                  <strong className="nataj-coord-effective-price">
                                    {formatNumericAmount(item.effective_price)}{' '}
                                    {displayCurrency}
                                  </strong>
                                  {item.has_active_offer ? (
                                    <span className="nataj-fav-old-price">
                                      {formatNumericAmount(item.original_price)}{' '}
                                      {displayCurrency}
                                    </span>
                                  ) : null}
                                  {Number(item.savings) > 0 ? (
                                    <span className="nataj-coord-saving-chip">
                                      <TagIcon size={13} />
                                      <span>
                                        توفير {formatNumericAmount(item.savings)}{' '}
                                        {displayCurrency}
                                      </span>
                                    </span>
                                  ) : null}
                                </div>

                                <div className="nataj-coord-item-actions">
                                  <button
                                    type="button"
                                    className="nataj-sage-pill"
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
                                    استبدال بديل
                                  </button>
                                  <Link
                                    to={`/products/${item.product.id}`}
                                    className="nataj-outline-pill"
                                  >
                                    عرض المنتج
                                  </Link>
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
                        <p>
                          يمكنك كتابة رسالة متابعة مثل «ارفع الميزانية إلى ...»
                          لإعادة التنسيق وإكمال بقية الفئات.
                        </p>
                      </div>
                    ) : null}

                    <div className="nataj-coord-order-footer">
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="nataj-coord-order-disabled-btn"
                        title="يتاح إتمام الطلب الموحد في المرحلة القادمة"
                      >
                        <LockIcon size={18} />
                        <span>إضافة للطلب</span>
                      </button>
                      <span className="nataj-coord-order-hint">
                        يتاح إتمام الطلب الموحد في المرحلة القادمة
                      </span>
                    </div>
                  </article>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          <div className="nataj-chat-composer-wrap">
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
                    disabled={planMutation.isPending}
                    onGovernorateChange={(nextGov) => {
                      setContext((prev) => ({
                        ...prev,
                        governorateId: nextGov,
                        districtId: 0,
                      }));
                    }}
                    onDistrictChange={(nextDist) => {
                      setContext((prev) => ({
                        ...prev,
                        districtId: nextDist,
                      }));
                    }}
                  />
                </div>
                <div className="nataj-chat-location-popover-actions">
                  <button
                    type="button"
                    className="nataj-outline-pill"
                    onClick={() => {
                      setContext((prev) => ({
                        ...prev,
                        governorateId: 0,
                        districtId: 0,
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
              className="nataj-chat-composer"
              onSubmit={handleComposerSubmit}
              noValidate
            >
              <div className="nataj-chat-composer-tools">
                <button
                  type="button"
                  className="nataj-chat-tool-pill"
                  aria-label="تبديل العملة السريعة"
                  title="اضغط لتبديل العملة بين الريال اليمني والسعودي"
                  onClick={() =>
                    setContext((prev) => ({
                      ...prev,
                      currency: prev.currency === 'YER' ? 'SAR' : 'YER',
                    }))
                  }
                >
                  {context.currency === 'YER' ? 'ريال يمني' : 'ريال سعودي'}
                </button>

                <button
                  type="button"
                  className={`nataj-chat-tool-pill${effectiveGovernorateId > 0 ? ' is-active' : ''}`}
                  aria-label="اختيار المنطقة الجغرافية"
                  aria-expanded={isLocationOpen}
                  onClick={() => setIsLocationOpen((prev) => !prev)}
                >
                  <PinIcon size={15} />
                  <span>{locationSummary || 'المنطقة'}</span>
                </button>
              </div>

              <div className="nataj-chat-input-row">
                <input
                  type="text"
                  className="nataj-chat-input"
                  aria-label="رسالتك إلى المنسّق الذكي"
                  placeholder="اكتب مناسبتك وميزانيتك ومنطقتك... مثال: خطوبة بـ 50000 ريال يمني في إب"
                  value={inputText}
                  disabled={planMutation.isPending}
                  onChange={(event) => setInputText(event.target.value)}
                />
                <button
                  type="submit"
                  className="nataj-olive-pill nataj-chat-send-btn"
                  disabled={planMutation.isPending || !inputText.trim()}
                >
                  إرسال
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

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
