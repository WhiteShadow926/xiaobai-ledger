import { useEffect, useState } from 'react';
import {
  BarChart3,
  Cloud,
  ListOrdered,
  LogOut,
  MessageCircleHeart,
  ShieldCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { AddOnsModal } from './components/AddOnsModal';
import { AdminConsoleTab } from './components/AdminConsoleTab';
import { AnalyticsExportTab } from './components/AnalyticsExportTab';
import { AuthScreen } from './components/AuthScreen';
import { ChatLedgerTab } from './components/ChatLedgerTab';
import { XiaoBaiMascot } from './components/HkIcons';
import { TransactionEditModal } from './components/TransactionEditModal';
import { TransactionsTab } from './components/TransactionsTab';
import { getHkTodayIso, HK_SKINS, UI_TEXT } from './data/hkPreset';
import {
  getSupabaseClient,
  isCloudConfigured,
  loadCloudUserData,
  loadOfflineQueue,
  loadSandboxState,
  materializeTransactionFromDraft,
  parseInputWithAiOrFallback,
  saveOfflineQueue,
  saveSandboxState,
} from './services/ledgerService';
import type {
  Category,
  ChatMessage,
  Lang,
  LanguageHint,
  PaymentMethodId,
  SkinId,
  Transaction,
  TransactionType,
  UserProfile,
} from './types/ledger';

type ActiveTab = 'chat' | 'ledger' | 'analytics' | 'admin';

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const [skin, setSkin] = useState<SkinId>(() => {
    const saved = window.localStorage.getItem('xiaobai_skin');
    return saved === 'neon' || saved === 'mtr' ? saved : 'cct';
  });
  const [lang, setLang] = useState<Lang>(() =>
    window.localStorage.getItem('xiaobai_lang') === 'en' ? 'en' : 'zh'
  );

  const [booting, setBooting] = useState(true);
  const [isSandbox, setIsSandbox] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);

  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [selectedMonth, setSelectedMonth] = useState<string>(getHkTodayIso().slice(0, 7));
  const [processingChat, setProcessingChat] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null | 'new'>(null);
  const [showAddOns, setShowAddOns] = useState(false);

  // Sync HTML data-skin attribute for instant zero-flash theme switching
  useEffect(() => {
    document.documentElement.setAttribute('data-skin', skin);
    window.localStorage.setItem('xiaobai_skin', skin);
  }, [skin]);

  useEffect(() => {
    window.localStorage.setItem('xiaobai_lang', lang);
  }, [lang]);

  // Persist sandbox state automatically when in Local Preview mode
  useEffect(() => {
    if (isSandbox && profile) {
      saveSandboxState({
        profile: { ...profile, skin, preferredLang: lang },
        categories,
        transactions,
        chatMessages,
      });
    }
  }, [isSandbox, profile, skin, lang, categories, transactions, chatMessages]);

  // Bootstrap Supabase Auth session listener
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setBooting(false);
      return;
    }

    let mounted = true;

    async function hydrateSession(userId: string, email: string) {
      try {
        const data = await loadCloudUserData(userId, email);
        if (!mounted) return;
        setProfile(data.profile);
        setCategories(data.categories);
        setTransactions(data.transactions);
        setChatMessages(data.chatMessages);
        setSkin(data.profile.skin);
        setLang(data.profile.preferredLang);
        setPendingQueueCount(loadOfflineQueue(userId).length);
        setIsSandbox(false);
      } finally {
        if (mounted) setBooting(false);
      }
    }

    void client.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user) {
        void hydrateSession(user.id, user.email || '');
      } else if (mounted) {
        setBooting(false);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        void hydrateSession(session.user.id, session.user.email || '');
      } else {
        setProfile(null);
        setCategories([]);
        setTransactions([]);
        setChatMessages([]);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  function enterLocalSandbox() {
    const state = loadSandboxState();
    setProfile(state.profile);
    setCategories(state.categories);
    setTransactions(state.transactions);
    setChatMessages(state.chatMessages);
    setSkin(state.profile.skin);
    setLang(state.profile.preferredLang);
    setIsSandbox(true);
  }

  async function syncProfilePatch(patch: Partial<UserProfile>) {
    if (!profile) return;
    const next = { ...profile, ...patch };
    setProfile(next);

    if (!isSandbox && isCloudConfigured()) {
      const client = getSupabaseClient();
      if (client) {
        await client
          .from('profiles')
          .update({
            preferred_lang: next.preferredLang,
            skin: next.skin,
            mascot_muted: next.mascotMuted,
            monthly_budget: next.monthlyBudget,
          })
          .eq('id', next.id);
      }
    }
  }

  function handleChangeSkin(nextSkin: SkinId) {
    setSkin(nextSkin);
    if (profile) void syncProfilePatch({ skin: nextSkin });
  }

  function handleChangeLang(nextLang: Lang) {
    setLang(nextLang);
    if (profile) void syncProfilePatch({ preferredLang: nextLang });
  }

  async function persistNewTransactions(newTxs: Transaction[]): Promise<void> {
    if (!profile || newTxs.length === 0) return;

    setTransactions((prev) => [...newTxs, ...prev]);

    if (isSandbox || !isCloudConfigured()) return;
    const client = getSupabaseClient();
    if (!client) return;

    const rows = newTxs.map((tx) => ({
      id: tx.id,
      user_id: profile.id,
      type: tx.type,
      category_id: tx.categoryId,
      category_slug_snapshot: tx.categorySlug,
      category_name_zh_snapshot: tx.categoryNameZh,
      category_name_en_snapshot: tx.categoryNameEn,
      icon_key_snapshot: tx.iconKey,
      color_hex_snapshot: tx.colorHex,
      amount: tx.amount,
      description: tx.description,
      payment_method: tx.paymentMethod,
      tx_date: tx.txDate,
      input_mode: tx.inputMode,
      raw_input: tx.rawInput ?? null,
      notes: tx.notes ?? null,
    }));

    const { error } = await client.from('transactions').insert(rows);
    if (error) {
      // Zero-data-loss offline queue
      const existing = loadOfflineQueue(profile.id);
      const marked = newTxs.map((tx) => ({ ...tx, pendingSync: true }));
      const nextQueue = [...existing, ...marked];
      saveOfflineQueue(profile.id, nextQueue);
      setPendingQueueCount(nextQueue.length);
      setTransactions((prev) =>
        prev.map((tx) => (marked.some((m) => m.id === tx.id) ? { ...tx, pendingSync: true } : tx))
      );
    }
  }

  async function persistChatMessage(msg: ChatMessage): Promise<void> {
    setChatMessages((prev) => [...prev, msg]);
    if (!profile || isSandbox || !isCloudConfigured()) return;
    const client = getSupabaseClient();
    if (!client) return;
    await client.from('chat_messages').insert({
      id: msg.id,
      user_id: profile.id,
      role: msg.role,
      content: msg.content,
      input_mode: msg.inputMode,
      provider: msg.provider ?? null,
      transaction_ids: msg.transactionIds,
    });
  }

  async function handleChatTextSubmit(text: string, mode: 'chat' | 'voice') {
    if (!profile) return;
    setProcessingChat(true);
    try {
      await persistChatMessage({
        id: makeId(),
        role: 'user',
        content: text,
        inputMode: mode,
        transactionIds: [],
        createdAt: new Date().toISOString(),
      });

      const parsed = await parseInputWithAiOrFallback({
        text,
        languageHint: 'auto',
        categories,
        mascotMuted: profile.mascotMuted,
        isSandbox,
      });

      const createdTxs = parsed.items.map((item) =>
        materializeTransactionFromDraft(item, categories, mode, text)
      );
      await persistNewTransactions(createdTxs);

      await persistChatMessage({
        id: makeId(),
        role: 'assistant',
        content:
          (lang === 'zh' ? parsed.mascotReplyZh : parsed.mascotReplyEn) +
          (parsed.quotaNotice ? `\n(${parsed.quotaNotice})` : ''),
        inputMode: mode,
        provider: parsed.provider,
        keySource: parsed.keySource,
        transactionIds: createdTxs.map((tx) => tx.id),
        createdAt: new Date().toISOString(),
      });
    } finally {
      setProcessingChat(false);
    }
  }

  async function handleChatImageSubmit(
    imageBase64: string,
    imageMimeType: string,
    sizeKb: number
  ) {
    if (!profile) return;
    setProcessingChat(true);
    try {
      await persistChatMessage({
        id: makeId(),
        role: 'user',
        content:
          lang === 'zh'
            ? `已上傳付款截圖（已壓縮至 ${sizeKb} KB，不儲存原圖）`
            : `Uploaded payment screenshot (${sizeKb} KB compressed, RAM-only)`,
        inputMode: 'screenshot',
        transactionIds: [],
        createdAt: new Date().toISOString(),
      });

      const parsed = await parseInputWithAiOrFallback({
        imageBase64,
        imageMimeType,
        languageHint: 'auto',
        categories,
        mascotMuted: profile.mascotMuted,
        isSandbox,
      });

      // Smart duplicate guard against existing same-day + amount + description entries
      let skippedDuplicates = 0;
      const freshItems = parsed.items.filter((draft) => {
        const normDesc = draft.description.toLowerCase().trim();
        const isDup = transactions.some(
          (tx) =>
            tx.txDate === draft.txDate &&
            Math.abs(tx.amount - draft.amount) < 0.01 &&
            tx.description.toLowerCase().trim() === normDesc
        );
        if (isDup) skippedDuplicates += 1;
        return !isDup;
      });

      const createdTxs = freshItems.map((item) =>
        materializeTransactionFromDraft(item, categories, 'screenshot', parsed.transcript)
      );
      await persistNewTransactions(createdTxs);

      const baseReply = lang === 'zh' ? parsed.mascotReplyZh : parsed.mascotReplyEn;
      const dupSuffix =
        skippedDuplicates > 0
          ? lang === 'zh'
            ? `（已自動略過 ${skippedDuplicates} 筆重複紀錄）`
            : ` (Auto-skipped ${skippedDuplicates} duplicate item(s))`
          : '';

      await persistChatMessage({
        id: makeId(),
        role: 'assistant',
        content: `${baseReply}${dupSuffix}`,
        inputMode: 'screenshot',
        provider: parsed.provider,
        keySource: parsed.keySource,
        transactionIds: createdTxs.map((tx) => tx.id),
        createdAt: new Date().toISOString(),
      });
    } finally {
      setProcessingChat(false);
    }
  }

  async function reloadCloudNow() {
    if (!profile || isSandbox || !isCloudConfigured()) return;
    const data = await loadCloudUserData(profile.id, profile.email);
    setProfile(data.profile);
    setCategories(data.categories);
    setTransactions(data.transactions);
    setChatMessages(data.chatMessages);
  }

  async function handleChatAudioSubmit(
    audioBase64: string,
    audioMimeType: string,
    languageHint: LanguageHint
  ) {
    if (!profile) return;
    setProcessingChat(true);
    try {
      const parsed = await parseInputWithAiOrFallback({
        audioBase64,
        audioMimeType,
        languageHint,
        categories,
        mascotMuted: profile.mascotMuted,
        isSandbox,
      });

      const transcript =
        parsed.transcript || (lang === 'zh' ? '(語音訊息)' : '(Voice message)');

      await persistChatMessage({
        id: makeId(),
        role: 'user',
        content: transcript,
        inputMode: 'voice',
        transactionIds: [],
        createdAt: new Date().toISOString(),
      });

      const createdTxs = parsed.items.map((item) =>
        materializeTransactionFromDraft(item, categories, 'voice', transcript)
      );
      await persistNewTransactions(createdTxs);

      await persistChatMessage({
        id: makeId(),
        role: 'assistant',
        content: lang === 'zh' ? parsed.mascotReplyZh : parsed.mascotReplyEn,
        inputMode: 'voice',
        provider: parsed.provider,
        keySource: parsed.keySource,
        transactionIds: createdTxs.map((tx) => tx.id),
        createdAt: new Date().toISOString(),
      });
    } finally {
      setProcessingChat(false);
    }
  }

  async function handleSaveTransactionModal(payload: {
    id?: string;
    type: TransactionType;
    category: Category;
    amount: number;
    description: string;
    paymentMethod: PaymentMethodId;
    txDate: string;
    notes: string;
  }) {
    if (!profile) return;
    const isEdit = Boolean(payload.id);

    if (isEdit && payload.id) {
      const updatedTx: Transaction | undefined = transactions.find((t) => t.id === payload.id);
      if (!updatedTx) return;
      const merged: Transaction = {
        ...updatedTx,
        type: payload.type,
        categoryId: payload.category.id,
        categorySlug: payload.category.slug,
        categoryNameZh: payload.category.nameZh,
        categoryNameEn: payload.category.nameEn,
        iconKey: payload.category.iconKey,
        colorHex: payload.category.colorHex,
        amount: payload.amount,
        description: payload.description,
        paymentMethod: payload.paymentMethod,
        txDate: payload.txDate,
        notes: payload.notes || undefined,
      };
      setTransactions((prev) => prev.map((t) => (t.id === merged.id ? merged : t)));
      if (!isSandbox && isCloudConfigured()) {
        const client = getSupabaseClient();
        await client
          ?.from('transactions')
          .update({
            type: merged.type,
            category_id: merged.categoryId,
            category_slug_snapshot: merged.categorySlug,
            category_name_zh_snapshot: merged.categoryNameZh,
            category_name_en_snapshot: merged.categoryNameEn,
            icon_key_snapshot: merged.iconKey,
            color_hex_snapshot: merged.colorHex,
            amount: merged.amount,
            description: merged.description,
            payment_method: merged.paymentMethod,
            tx_date: merged.txDate,
            notes: merged.notes ?? null,
          })
          .eq('id', merged.id);
      }
    } else {
      const created: Transaction = {
        id: makeId(),
        type: payload.type,
        categoryId: payload.category.id,
        categorySlug: payload.category.slug,
        categoryNameZh: payload.category.nameZh,
        categoryNameEn: payload.category.nameEn,
        iconKey: payload.category.iconKey,
        colorHex: payload.category.colorHex,
        amount: payload.amount,
        description: payload.description,
        paymentMethod: payload.paymentMethod,
        txDate: payload.txDate,
        inputMode: 'manual',
        notes: payload.notes || undefined,
        createdAt: new Date().toISOString(),
      };
      await persistNewTransactions([created]);
    }

    setEditingTx(null);
  }

  async function handleDeleteTransaction(txId: string) {
    setTransactions((prev) => prev.filter((t) => t.id !== txId));
    if (!isSandbox && isCloudConfigured()) {
      const client = getSupabaseClient();
      await client?.from('transactions').delete().eq('id', txId);
    }
  }

  async function handleCreateCategory(input: {
    type: TransactionType;
    nameZh: string;
    nameEn: string;
    colorHex: string;
  }) {
    if (!profile) return;
    const slug = `custom_${Date.now().toString(36)}`;
    const newCat: Category = {
      id: makeId(),
      slug,
      type: input.type,
      nameZh: input.nameZh,
      nameEn: input.nameEn,
      iconKey: 'other',
      colorHex: input.colorHex,
      sortOrder: categories.length * 10 + 200,
      isArchived: false,
    };

    if (!isSandbox && isCloudConfigured()) {
      const client = getSupabaseClient();
      const { data } = await client!
        .from('categories')
        .insert({
          id: newCat.id,
          user_id: profile.id,
          slug: newCat.slug,
          type: newCat.type,
          name_zh: newCat.nameZh,
          name_en: newCat.nameEn,
          icon_key: newCat.iconKey,
          color_hex: newCat.colorHex,
          sort_order: newCat.sortOrder,
        })
        .select('*')
        .single();
      if (data) newCat.id = data.id;
    }

    setCategories((prev) => [...prev, newCat]);
  }

  async function handleToggleArchiveCategory(catId: string, archived: boolean) {
    setCategories((prev) =>
      prev.map((c) => (c.id === catId ? { ...c, isArchived: archived } : c))
    );
    if (!isSandbox && isCloudConfigured()) {
      const client = getSupabaseClient();
      await client?.from('categories').update({ is_archived: archived }).eq('id', catId);
    }
  }

  async function handleSignOut() {
    if (isSandbox) {
      setIsSandbox(false);
      setProfile(null);
      return;
    }
    const client = getSupabaseClient();
    await client?.auth.signOut();
  }

  if (booting) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3">
        <XiaoBaiMascot className="w-16 h-16 animate-bounce" />
        <p className="text-sm font-black">小白記賬載入中…</p>
      </div>
    );
  }

  if (!profile) {
    return (
      <AuthScreen
        lang={lang}
        skin={skin}
        onChangeLang={handleChangeLang}
        onChangeSkin={handleChangeSkin}
        onEnterSandbox={enterLocalSandbox}
      />
    );
  }

  const t = UI_TEXT[lang];

  return (
    <div className="min-h-dvh flex flex-col">
      <div className="hk-top-strip sticky top-0 z-30" />

      {/* Top Navigation Header */}
      <header
        className="sticky top-[6px] z-20 backdrop-blur-md border-b"
        style={{
          backgroundColor: 'var(--bg-header)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="max-w-4xl mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <XiaoBaiMascot className="w-10 h-10 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black leading-none">{t.appName}</h1>
                <span
                  className="text-[10px] font-black px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                  style={{
                    backgroundColor: isSandbox
                      ? 'var(--accent-warn)'
                      : 'rgba(16,185,129,0.16)',
                    color: isSandbox ? 'var(--accent-warn-text)' : 'var(--accent-primary)',
                  }}
                >
                  <Cloud className="w-3 h-3" />
                  {isSandbox ? (lang === 'zh' ? '預覽試玩' : 'Preview') : profile.displayName}
                </span>
                {pendingQueueCount > 0 && (
                  <span
                    className="text-[10px] font-black px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: 'rgba(239,68,68,0.16)',
                      color: 'var(--accent-danger)',
                    }}
                  >
                    {pendingQueueCount} {t.pendingQueue}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {isSandbox ? t.sandboxBadge : t.cloudBadge}
              </p>
            </div>
          </div>

          {/* Right Controls: 3 HK Skins, Mascot Mute, Language, Sign Out */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div
              className="flex items-center rounded-full p-0.5 border"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {HK_SKINS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleChangeSkin(s.id)}
                  className="px-2 py-1 rounded-full text-[11px] font-bold transition cursor-pointer"
                  style={{
                    backgroundColor: skin === s.id ? 'var(--accent-warn)' : 'transparent',
                    color: skin === s.id ? 'var(--accent-warn-text)' : 'var(--text-muted)',
                  }}
                >
                  {lang === 'zh' ? s.labelZh : s.labelEn}
                </button>
              ))}
            </div>

            {!isSandbox && (
              <button
                type="button"
                onClick={() => setShowAddOns(true)}
                className="hk-btn px-2.5 py-1 text-xs font-black inline-flex items-center gap-1"
                style={{
                  backgroundColor: 'var(--accent-warn)',
                  color: 'var(--accent-warn-text)',
                }}
                title={lang === 'zh' ? '手機拍卡自動記賬 & 自備 AI 密鑰' : 'Phone Auto-Record & Own AI Key'}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{lang === 'zh' ? '自動記賬' : 'Auto-Link'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void syncProfilePatch({ mascotMuted: !profile.mascotMuted })}
              className="hk-btn px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
              title={profile.mascotMuted ? t.unmuteMascot : t.muteMascot}
            >
              {profile.mascotMuted ? (
                <VolumeX className="w-3.5 h-3.5 opacity-60" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
              )}
              <span className="hidden md:inline">
                {profile.mascotMuted ? t.unmuteMascot : t.muteMascot}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleChangeLang(lang === 'zh' ? 'en' : 'zh')}
              className="hk-btn px-2.5 py-1 text-xs font-black"
              style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
            >
              {lang === 'zh' ? 'EN' : '繁'}
            </button>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="hk-btn px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
              title={t.logout}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Main Feature Tabs (Admin Console shown ONLY for Admin accounts) */}
        <div className="max-w-4xl mx-auto px-3 sm:px-5 pb-2.5">
          <div
            className={`grid ${profile.isAdmin && !isSandbox ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5 sm:gap-2 p-1 rounded-xl`}
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1.5px solid var(--border-subtle)',
            }}
          >
            {(
              [
                ['chat', t.tabChat, MessageCircleHeart],
                ['ledger', t.tabLedger, ListOrdered],
                ['analytics', t.tabAnalytics, BarChart3],
                ...(profile.isAdmin && !isSandbox
                  ? ([['admin', lang === 'zh' ? '管理後台' : 'Admin', ShieldCheck]] as const)
                  : []),
              ] as const
            ).map(([tabId, label, Icon]) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className="py-2 px-1 rounded-lg text-[11px] sm:text-sm font-black flex items-center justify-center gap-1 sm:gap-1.5 transition cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-primary)' : 'transparent',
                    color: active ? 'var(--accent-primary-text)' : 'var(--text-muted)',
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="max-w-4xl w-full mx-auto px-3 sm:px-5 pt-4 flex-1">
        {activeTab === 'chat' && (
          <ChatLedgerTab
            lang={lang}
            mascotMuted={profile.mascotMuted}
            isSandbox={isSandbox}
            messages={chatMessages}
            transactions={transactions}
            processing={processingChat}
            onSubmitText={handleChatTextSubmit}
            onSubmitAudio={handleChatAudioSubmit}
            onSubmitImage={handleChatImageSubmit}
            onEditTransaction={(tx) => setEditingTx(tx)}
            onDeleteTransaction={(id) => void handleDeleteTransaction(id)}
          />
        )}

        {activeTab === 'ledger' && (
          <TransactionsTab
            lang={lang}
            categories={categories}
            transactions={transactions}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            onAddManual={() => setEditingTx('new')}
            onEditTransaction={(tx) => setEditingTx(tx)}
            onDeleteTransaction={(id) => void handleDeleteTransaction(id)}
            onCreateCategory={handleCreateCategory}
            onToggleArchiveCategory={handleToggleArchiveCategory}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsExportTab
            lang={lang}
            userName={profile.displayName}
            transactions={transactions}
            monthlyBudget={profile.monthlyBudget}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
            onUpdateBudget={(nextBudget) => syncProfilePatch({ monthlyBudget: nextBudget })}
          />
        )}

        {activeTab === 'admin' && profile.isAdmin && !isSandbox && (
          <AdminConsoleTab lang={lang} currentUserId={profile.id} />
        )}
      </main>

      {/* Add / Edit Transaction Modal */}
      {editingTx && (
        <TransactionEditModal
          lang={lang}
          categories={categories}
          initial={editingTx === 'new' ? null : editingTx}
          onClose={() => setEditingTx(null)}
          onSave={(payload) => void handleSaveTransactionModal(payload)}
        />
      )}

      {/* Optional Phone Auto-Record & BYOK Add-Ons Modal */}
      {showAddOns && !isSandbox && (
        <AddOnsModal
          lang={lang}
          onClose={() => setShowAddOns(false)}
          onDataMutated={reloadCloudNow}
        />
      )}
    </div>
  );
}
