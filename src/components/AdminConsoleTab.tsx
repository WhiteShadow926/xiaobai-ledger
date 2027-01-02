import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Database,
  ExternalLink,
  GitBranch,
  KeyRound,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { fetchAdminDashboard, postAdminAction } from '../services/ledgerService';
import type {
  AdminDashboardResponse,
  AdminUserRecord,
  Lang,
  PlanTier,
} from '../types/ledger';

interface AdminConsoleTabProps {
  lang: Lang;
  currentUserId: string;
}

const TIER_LABELS: Record<PlanTier, { zh: string; en: string; color: string }> = {
  owner: { zh: '創辦人 Owner', en: 'Owner', color: '#F59E0B' },
  vip: { zh: '永久 VIP', en: 'VIP Unlimited', color: '#8B5CF6' },
  pro: { zh: '專業版 Pro', en: 'Pro Plan', color: '#10B981' },
  free_trial: { zh: '免費試用', en: 'Free Trial', color: '#64748B' },
};

function formatShortDate(iso: string | null): string {
  if (!iso) return '-';
  return iso.slice(0, 10);
}

export function AdminConsoleTab({ lang, currentUserId }: AdminConsoleTabProps) {
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [search, setSearch] = useState('');

  // Settings form state
  const [inviteRequired, setInviteRequired] = useState(true);
  const [inviteCode, setInviteCode] = useState('White');
  const [defaultTier, setDefaultTier] = useState<PlanTier>('free_trial');
  const [defaultLimit, setDefaultLimit] = useState(50);
  const [defaultShotLimit, setDefaultShotLimit] = useState(5);
  const [platformCap, setPlatformCap] = useState(1200);
  const [savingSettings, setSavingSettings] = useState(false);

  // Modals
  const [resetTarget, setResetTarget] = useState<AdminUserRecord | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const [editTarget, setEditTarget] = useState<AdminUserRecord | null>(null);
  const [editTier, setEditTier] = useState<PlanTier>('free_trial');
  const [editLimit, setEditLimit] = useState(50);
  const [editShotLimit, setEditShotLimit] = useState(5);
  const [editApproved, setEditApproved] = useState(true);
  const [editExpiry, setEditExpiry] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createName, setCreateName] = useState('');
  const [createPass, setCreatePass] = useState('');
  const [createTier, setCreateTier] = useState<PlanTier>('free_trial');
  const [createLimit, setCreateLimit] = useState(50);
  const [createShotLimit, setCreateShotLimit] = useState(5);
  const [createNotes, setCreateNotes] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const res = await fetchAdminDashboard();
      setData(res);
      setInviteRequired(res.settings.inviteCodeRequired);
      setInviteCode(res.settings.inviteCode);
      setDefaultTier(res.settings.defaultPlanTier);
      setDefaultLimit(res.settings.defaultDailyAiLimit);
      setDefaultShotLimit(res.settings.defaultDailyScreenshotLimit ?? 5);
      setPlatformCap(res.settings.platformDailyAiCap);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  function flash(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(''), 4000);
  }

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter((u) =>
      `${u.email} ${u.displayName} ${u.adminNotes} ${u.planTier}`.toLowerCase().includes(q)
    );
  }, [data, search]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setError('');
    try {
      const res = await postAdminAction({
        action: 'update_settings',
        inviteCodeRequired: inviteRequired,
        inviteCode,
        defaultPlanTier: defaultTier,
        defaultDailyAiLimit: defaultLimit,
        defaultDailyScreenshotLimit: defaultShotLimit,
        platformDailyAiCap: platformCap,
      });
      if (!res.ok) throw new Error(res.error || 'Failed');
      flash(lang === 'zh' ? '平台邀請碼與配額設定已儲存！' : 'Platform settings saved!');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSettings(false);
    }
  }

  function openEditUser(u: AdminUserRecord) {
    setEditTarget(u);
    setEditTier(u.planTier);
    setEditLimit(u.dailyAiLimit);
    setEditShotLimit(u.dailyScreenshotLimit ?? 5);
    setEditApproved(u.isApproved);
    setEditExpiry(u.planExpiresAt ? u.planExpiresAt.slice(0, 10) : '');
    setEditNotes(u.adminNotes || '');
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusyAction(true);
    setError('');
    try {
      const res = await postAdminAction({
        action: 'update_user',
        userId: editTarget.id,
        planTier: editTier,
        dailyAiLimit: editLimit,
        dailyScreenshotLimit: editShotLimit,
        isApproved: editApproved,
        planExpiresAt: editExpiry ? `${editExpiry}T23:59:59Z` : null,
        adminNotes: editNotes,
      });
      if (!res.ok) throw new Error(res.error || 'Failed');
      setEditTarget(null);
      flash(lang === 'zh' ? `已更新 ${editTarget.email} 的方案與權限` : `Updated ${editTarget.email}`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget || newPassword.length < 6) return;
    setBusyAction(true);
    setError('');
    try {
      const res = await postAdminAction({
        action: 'reset_password',
        userId: resetTarget.id,
        newPassword,
      });
      if (!res.ok) throw new Error(res.error || 'Failed');
      const targetEmail = resetTarget.email;
      setResetTarget(null);
      setNewPassword('');
      flash(
        lang === 'zh'
          ? `已為 ${targetEmail} 重設新密碼！你可直接通知對方用新密碼登入。`
          : `Password reset for ${targetEmail}! Share the temporary password with them.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction(true);
    setError('');
    try {
      const res = await postAdminAction({
        action: 'create_user',
        email: createEmail,
        displayName: createName,
        password: createPass,
        planTier: createTier,
        dailyAiLimit: createLimit,
        dailyScreenshotLimit: createShotLimit,
        adminNotes: createNotes,
      });
      if (!res.ok) throw new Error(res.error || 'Failed');
      setShowCreateModal(false);
      setCreateEmail('');
      setCreateName('');
      setCreatePass('');
      setCreateNotes('');
      flash(lang === 'zh' ? '已建立朋友賬戶並自動啟用！' : 'Friend account created and approved!');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="hk-card p-8 text-center">
        <p className="text-sm font-black">
          {lang === 'zh' ? '正在載入管理後台數據…' : 'Loading Admin Console…'}
        </p>
      </div>
    );
  }

  const summary = data?.summary;
  const aiTodayPct = summary
    ? Math.min(100, (summary.aiOwnerCallsToday / Math.max(1, summary.platformDailyAiCap)) * 100)
    : 0;
  const dbPct = summary
    ? Math.min(100, (summary.totalTransactionsStored / summary.estimatedDbCapacityLimit) * 100)
    : 0;

  return (
    <div className="space-y-4 pb-10">
      {/* Header Banner */}
      <div className="hk-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--accent-warn)',
              color: 'var(--accent-warn-text)',
              borderColor: 'var(--border-color)',
            }}
          >
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black">
                {lang === 'zh' ? '小白記賬 · 管理後台 (Owner Only)' : 'XiaoBai Admin & Quota Console'}
              </h2>
              <span
                className="text-[10px] font-black px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-primary-text)' }}
              >
                v1.2.1
              </span>
            </div>
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? '只對管理員顯示：監察用戶人數、公共 vs 自備 AI 配額、拍卡免 AI 命中率、重設密碼與版本還原。'
                : 'Owner-only view: monitor users, shared vs BYOK quotas, zero-AI webhook hits, password resets & version rollbacks.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="hk-btn px-3 py-1.5 text-xs font-black inline-flex items-center gap-1.5"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-text)',
            }}
          >
            <UserPlus className="w-3.5 h-3.5" />
            {lang === 'zh' ? '新增朋友賬戶' : 'Add User'}
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            className="hk-btn px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1"
            style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'zh' ? '重新整理' : 'Refresh'}
          </button>
        </div>
      </div>

      {toast && (
        <div
          className="hk-card px-4 py-2.5 text-xs font-black"
          style={{ backgroundColor: 'rgba(16,185,129,0.16)', color: 'var(--accent-primary)' }}
        >
          ✓ {toast}
        </div>
      )}

      {error && (
        <div
          className="hk-card px-4 py-2.5 text-xs font-black"
          style={{ backgroundColor: 'rgba(239,68,68,0.15)', color: 'var(--accent-danger)' }}
        >
          {error}
        </div>
      )}

      {/* Section 1: Platform Telemetry & Quota Health */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="hk-card p-3.5 space-y-1">
            <div className="flex items-center justify-between text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              <span>{lang === 'zh' ? '註冊總用戶' : 'Total Users'}</span>
              <Users className="w-4 h-4" />
            </div>
            <p className="text-2xl font-black">{summary.totalUsers}</p>
            <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? `7日活躍 ${summary.activeUsers7d} · 自備 Key ${summary.byokUsersCount} 人`
                : `7d active ${summary.activeUsers7d} · BYOK ${summary.byokUsersCount}`}
            </p>
          </div>

          <div className="hk-card p-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              <span>{lang === 'zh' ? '今日公共 AI 配額' : 'Owner AI Quota Today'}</span>
              <Sparkles className="w-4 h-4" />
            </div>
            <p className="text-2xl font-black">
              {summary.aiOwnerCallsToday}{' '}
              <span className="text-xs font-bold opacity-60">/ {summary.platformDailyAiCap}</span>
            </p>
            <div
              className="w-full h-2 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bg-card-subtle)' }}
            >
              <div
                className="h-full"
                style={{
                  width: `${aiTodayPct}%`,
                  backgroundColor: aiTodayPct > 80 ? 'var(--accent-danger)' : 'var(--accent-primary)',
                }}
              />
            </div>
            <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? `自備Key免額度 ${summary.aiByokCallsToday} · 截圖 ${summary.screenshotsToday} 張`
                : `BYOK $0: ${summary.aiByokCallsToday} · Shots: ${summary.screenshotsToday}`}
            </p>
          </div>

          <div className="hk-card p-3.5 space-y-1">
            <div className="flex items-center justify-between text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              <span>{lang === 'zh' ? '手機拍卡自動記賬' : 'Phone Auto-Taps'}</span>
              <Activity className="w-4 h-4" />
            </div>
            <p className="text-2xl font-black">{summary.webhookTotalTriggers}</p>
            <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? `免 AI 命中 ${summary.webhookZeroAiTriggers} 次 · 本月 AI ${summary.aiCallsThisMonth}`
                : `0-AI hits: ${summary.webhookZeroAiTriggers} · Mo AI: ${summary.aiCallsThisMonth}`}
            </p>
          </div>

          <div className="hk-card p-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              <span>{lang === 'zh' ? '資料庫容量用量' : 'Free DB Capacity'}</span>
              <Database className="w-4 h-4" />
            </div>
            <p className="text-2xl font-black">
              {summary.totalTransactionsStored.toLocaleString()}
            </p>
            <div
              className="w-full h-2 rounded-full overflow-hidden"
              style={{ backgroundColor: 'var(--bg-card-subtle)' }}
            >
              <div
                className="h-full"
                style={{
                  width: `${Math.max(1, dbPct)}%`,
                  backgroundColor: 'var(--accent-primary)',
                }}
              />
            </div>
            <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? `免費 500MB 可存 ~60萬筆 (${dbPct.toFixed(2)}%)`
                : `~600k free entries (${dbPct.toFixed(2)}% used)`}
            </p>
          </div>
        </div>
      )}

      {/* Section 2: Platform Registration & Quota Settings */}
      <form onSubmit={handleSaveSettings} className="hk-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Settings2 className="w-4 h-4" />
          <h3 className="text-sm font-black">
            {lang === 'zh' ? '註冊邀請碼 & 免費額度保護設定' : 'Invite Code & Quota Guard Settings'}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-bold mb-1">
              {lang === 'zh' ? '當前邀請碼' : 'Active Invite Code'}
            </label>
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              className="hk-input w-full px-3 py-1.5 text-sm font-black"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1">
              {lang === 'zh' ? '新用戶預設方案' : 'Default Tier'}
            </label>
            <select
              value={defaultTier}
              onChange={(e) => setDefaultTier(e.target.value as PlanTier)}
              className="hk-input w-full px-2.5 py-1.5 text-sm font-bold"
            >
              <option value="free_trial">Free Trial (免費試用)</option>
              <option value="pro">Pro (專業版)</option>
              <option value="vip">VIP (永久免費)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1">
              {lang === 'zh' ? '預設每日 AI 上限' : 'Default AI/Day'}
            </label>
            <input
              type="number"
              min={0}
              max={999999}
              value={defaultLimit}
              onChange={(e) => setDefaultLimit(Number(e.target.value))}
              className="hk-input w-full px-3 py-1.5 text-sm font-black"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1">
              {lang === 'zh' ? '預設每日截圖上限' : 'Default Shots/Day'}
            </label>
            <input
              type="number"
              min={0}
              max={999999}
              value={defaultShotLimit}
              onChange={(e) => setDefaultShotLimit(Number(e.target.value))}
              className="hk-input w-full px-3 py-1.5 text-sm font-black"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1">
              {lang === 'zh' ? '全站每日 AI 上限' : 'Platform AI Cap'}
            </label>
            <input
              type="number"
              min={10}
              max={100000}
              value={platformCap}
              onChange={(e) => setPlatformCap(Number(e.target.value))}
              className="hk-input w-full px-3 py-1.5 text-sm font-black"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={inviteRequired}
              onChange={(e) => setInviteRequired(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            {lang === 'zh'
              ? '註冊時必須填寫邀請碼（建議朋友試玩期開啟，公開售賣時可關閉）'
              : 'Require invite code on sign-up (keep on during friends beta)'}
          </label>

          <button
            type="submit"
            disabled={savingSettings}
            className="hk-btn px-4 py-1.5 text-xs font-black"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-primary-text)',
            }}
          >
            {savingSettings
              ? lang === 'zh'
                ? '儲存中…'
                : 'Saving…'
              : lang === 'zh'
                ? '儲存平台設定'
                : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Section 3: Centralized User Account Directory */}
      <div className="hk-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black">
            {lang === 'zh'
              ? `註冊賬戶列表 (${filteredUsers.length})`
              : `Registered Accounts (${filteredUsers.length})`}
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'zh' ? '搜尋電郵、暱稱或備註…' : 'Search email, name, notes…'}
              className="hk-input w-full pl-9 pr-3 py-1.5 text-xs font-medium"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          {filteredUsers.map((u) => {
            const tierMeta = TIER_LABELS[u.planTier] || TIER_LABELS.free_trial;
            const unlimited = u.isAdmin || u.planTier === 'owner' || u.planTier === 'vip' || u.hasByok;
            return (
              <div
                key={u.id}
                className="hk-subtle p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-black">{u.displayName}</span>
                    <span
                      className="text-[10px] font-black px-2 py-0.5 rounded-full text-white"
                      style={{ backgroundColor: tierMeta.color }}
                    >
                      {lang === 'zh' ? tierMeta.zh : tierMeta.en}
                    </span>
                    <span
                      className="text-[10px] font-black px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: u.isApproved
                          ? 'rgba(16,185,129,0.16)'
                          : 'rgba(239,68,68,0.16)',
                        color: u.isApproved ? 'var(--accent-primary)' : 'var(--accent-danger)',
                      }}
                    >
                      {u.isApproved
                        ? lang === 'zh'
                          ? '已啟用'
                          : 'Active'
                        : lang === 'zh'
                          ? '已停用'
                          : 'Suspended'}
                    </span>
                    {u.hasByok && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-600 dark:text-indigo-300">
                        🔑 BYOK ($0)
                      </span>
                    )}
                    {u.webhookEnabled && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300">
                        ⚡ Auto-Tap
                      </span>
                    )}
                  </div>

                  <p className="text-xs font-bold break-all" style={{ color: 'var(--text-muted)' }}>
                    {u.email}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                    <span>
                      {lang === 'zh' ? '註冊' : 'Joined'}: {formatShortDate(u.createdAt)}
                    </span>
                    <span>
                      {lang === 'zh' ? '最後登入' : 'Last'}: {formatShortDate(u.lastSignInAt)}
                    </span>
                    <span>
                      {lang === 'zh' ? '記賬' : 'Entries'}: {u.txCount}
                    </span>
                    <span>
                      AI: <strong>{u.aiUsedToday}/{unlimited ? '∞' : u.dailyAiLimit}</strong> ({u.aiUsedMonth}/mo)
                    </span>
                    <span>
                      📷: <strong>{u.screenshotsUsedToday}/{unlimited ? '∞' : u.dailyScreenshotLimit}</strong>
                    </span>
                  </div>

                  {u.adminNotes && (
                    <p className="text-[11px] italic opacity-80">📝 {u.adminNotes}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditUser(u)}
                    className="hk-btn px-3 py-1.5 text-xs font-bold"
                    style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
                  >
                    {lang === 'zh' ? '方案與配額' : 'Plan & Quota'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(u);
                      setNewPassword('');
                    }}
                    className="hk-btn px-3 py-1.5 text-xs font-black inline-flex items-center gap-1"
                    style={{
                      backgroundColor: 'var(--accent-warn)',
                      color: 'var(--accent-warn-text)',
                    }}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {lang === 'zh' ? '重設密碼' : 'Reset PW'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 4: Version Control & 1-Click Instant Rollback Center */}
      <div className="hk-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4" />
            <h3 className="text-sm font-black">
              {lang === 'zh' ? '版本控制與一鍵還原中心 (Zero Data Loss)' : 'Version Control & Instant Rollback Center'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="https://vercel.com/edi-2404/xiaobai-ledger/deployments"
              target="_blank"
              rel="noreferrer"
              className="hk-btn px-3 py-1.5 text-xs font-black inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--accent-warn)', color: 'var(--accent-warn-text)' }}
            >
              Vercel Instant Rollback
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://github.com/WhiteShadow926/xiaobai-ledger/releases"
              target="_blank"
              rel="noreferrer"
              className="hk-btn px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1"
              style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
            >
              GitHub Releases
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="hk-subtle p-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-black">v1.2.1 (Current Live)</span>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600">
                Active
              </span>
            </div>
            <p style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? '升級 5 種香港免 VPN 自備 AI 密鑰方案（Vertex AI / OpenRouter / 智譜 GLM 免費識圖 / SiliconFlow / DeepSeek）及完整分別對照表。'
                : 'Upgrades BYOK with 5 HK VPN-free presets (Vertex AI, OpenRouter, Zhipu GLM free vision, SiliconFlow, DeepSeek) & clear comparison guide.'}
            </p>
          </div>

          <div className="hk-subtle p-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-black">v1.2.0 (3f76e49)</span>
              <span className="text-[10px] font-bold opacity-70">Saved Snapshot</span>
            </div>
            <p style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? '新增可選「⚡ 手機拍卡自動記賬」(0 AI 優先)、壓縮「📷 截圖識單」及初版 BYOK。'
                : 'Adds optional Phone Auto-Record (0-AI-first), compressed Screenshot AI scan, and initial BYOK.'}
            </p>
          </div>

          <div className="hk-subtle p-3 space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-black">v1.1.0 (af12c34)</span>
              <span className="text-[10px] font-bold opacity-70">Baseline</span>
            </div>
            <p style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? '招財貓 iPhone 圖示 + 管理後台 + 年度／月度報表（可隨時 1-Click 還原，絕不遺失資料）。'
                : 'Lucky Cat iOS icon + Admin Console + Monthly/Yearly analytics (1-click rollback anytime).'}
            </p>
          </div>
        </div>
      </div>

      {/* Modal 1: Reset Friend's Password */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setResetTarget(null)}
        >
          <form
            onSubmit={handleResetPassword}
            onClick={(e) => e.stopPropagation()}
            className="hk-card-lg w-full max-w-sm p-5 space-y-3 animate-pop-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">
                {lang === 'zh' ? '直接重設用戶密碼' : 'Reset User Password'}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ backgroundColor: 'var(--bg-card-subtle)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              {resetTarget.displayName} ({resetTarget.email})
            </p>
            <div>
              <label className="block text-xs font-bold mb-1">
                {lang === 'zh' ? '設定新臨時密碼 (最少 6 位)' : 'New Temporary Password (min 6 chars)'}
              </label>
              <input
                type="text"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="e.g. XiaoBai888"
                className="hk-input w-full px-3 py-2 text-sm font-black"
                required
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="hk-btn flex-1 py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
              >
                {lang === 'zh' ? '取消' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="hk-btn flex-1 py-2 text-xs font-black"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-text)',
                }}
              >
                {lang === 'zh' ? '確認重設' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Edit Plan Tier, Daily AI & Screenshot Quotas, Expiry & Status */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setEditTarget(null)}
        >
          <form
            onSubmit={handleSaveUser}
            onClick={(e) => e.stopPropagation()}
            className="hk-card-lg w-full max-w-md p-5 space-y-3 animate-pop-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">
                {lang === 'zh' ? '管理用戶方案與配額' : 'Manage Plan & Quotas'}
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ backgroundColor: 'var(--bg-card-subtle)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
              {editTarget.displayName} ({editTarget.email})
            </p>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {lang === 'zh' ? '方案級別' : 'Plan Tier'}
                </label>
                <select
                  value={editTier}
                  onChange={(e) => {
                    const next = e.target.value as PlanTier;
                    setEditTier(next);
                    if (next === 'free_trial') {
                      setEditLimit(50);
                      setEditShotLimit(5);
                    } else if (next === 'pro') {
                      setEditLimit(300);
                      setEditShotLimit(30);
                    } else {
                      setEditLimit(999999);
                      setEditShotLimit(999999);
                    }
                  }}
                  className="hk-input w-full px-2 py-2 text-xs font-bold"
                >
                  <option value="free_trial">Free Trial</option>
                  <option value="pro">Pro</option>
                  <option value="vip">VIP</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {lang === 'zh' ? '每日 AI 上限' : 'AI / Day'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={999999}
                  value={editLimit}
                  onChange={(e) => setEditLimit(Number(e.target.value))}
                  className="hk-input w-full px-2.5 py-2 text-xs font-black"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {lang === 'zh' ? '每日截圖上限' : 'Shots / Day'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={999999}
                  value={editShotLimit}
                  onChange={(e) => setEditShotLimit(Number(e.target.value))}
                  className="hk-input w-full px-2.5 py-2 text-xs font-black"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                {lang === 'zh' ? '方案到期日 (留空代表不設期限)' : 'Plan Expiry Date (blank = no expiry)'}
              </label>
              <input
                type="date"
                value={editExpiry}
                onChange={(e) => setEditExpiry(e.target.value)}
                className="hk-input w-full px-3 py-2 text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                {lang === 'zh' ? '管理員備註' : 'Admin Notes'}
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="hk-input w-full px-3 py-2 text-xs font-medium"
              />
            </div>

            {editTarget.id !== currentUserId && (
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editApproved}
                  onChange={(e) => setEditApproved(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                {lang === 'zh' ? '賬戶已啟用（取消勾選即暫停使用權限，保留歷史紀錄）' : 'Account Active (uncheck to suspend without deleting data)'}
              </label>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="hk-btn flex-1 py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
              >
                {lang === 'zh' ? '取消' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="hk-btn flex-1 py-2 text-xs font-black"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-text)',
                }}
              >
                {lang === 'zh' ? '儲存更改' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: Direct Create Friend Account */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateUser}
            onClick={(e) => e.stopPropagation()}
            className="hk-card-lg w-full max-w-md p-5 space-y-3 animate-pop-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">
                {lang === 'zh' ? '直接為朋友開立賬戶' : 'Create Friend Account'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ backgroundColor: 'var(--bg-card-subtle)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={lang === 'zh' ? '朋友暱稱' : 'Display Name'}
                className="hk-input w-full px-3 py-2 text-xs font-bold"
                required
              />
              <input
                type="email"
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                placeholder={lang === 'zh' ? '電郵地址' : 'Email Address'}
                className="hk-input w-full px-3 py-2 text-xs font-bold"
                required
              />
              <input
                type="text"
                minLength={6}
                value={createPass}
                onChange={(e) => setCreatePass(e.target.value)}
                placeholder={lang === 'zh' ? '初始密碼 (最少 6 位)' : 'Initial Password (min 6 chars)'}
                className="hk-input w-full px-3 py-2 text-xs font-bold"
                required
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={createTier}
                  onChange={(e) => setCreateTier(e.target.value as PlanTier)}
                  className="hk-input px-2 py-2 text-xs font-bold"
                >
                  <option value="free_trial">Free Trial</option>
                  <option value="pro">Pro</option>
                  <option value="vip">VIP</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={createLimit}
                  onChange={(e) => setCreateLimit(Number(e.target.value))}
                  placeholder="AI/day"
                  className="hk-input px-2.5 py-2 text-xs font-black"
                />
                <input
                  type="number"
                  min={0}
                  value={createShotLimit}
                  onChange={(e) => setCreateShotLimit(Number(e.target.value))}
                  placeholder="Shots/day"
                  className="hk-input px-2.5 py-2 text-xs font-black"
                />
              </div>
              <input
                type="text"
                value={createNotes}
                onChange={(e) => setCreateNotes(e.target.value)}
                placeholder={lang === 'zh' ? '備註 (選填)' : 'Notes (optional)'}
                className="hk-input w-full px-3 py-2 text-xs"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="hk-btn flex-1 py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
              >
                {lang === 'zh' ? '取消' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="hk-btn flex-1 py-2 text-xs font-black"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-text)',
                }}
              >
                {lang === 'zh' ? '立即開戶' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
