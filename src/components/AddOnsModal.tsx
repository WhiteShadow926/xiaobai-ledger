import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { formatHkd } from '../data/hkPreset';
import { fetchAddOnConfig, postAddOnAction } from '../services/ledgerService';
import type { AddOnConfigResponse, Lang } from '../types/ledger';

interface AddOnsModalProps {
  lang: Lang;
  onClose: () => void;
  onDataMutated: () => Promise<void>;
}

export function AddOnsModal({ lang, onClose, onDataMutated }: AddOnsModalProps) {
  const [section, setSection] = useState<'auto' | 'byok'>('auto');
  const [guideOs, setGuideOs] = useState<'ios' | 'android' | 'screenshot'>('ios');

  const [config, setConfig] = useState<AddOnConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // BYOK form state
  const [byokProvider, setByokProvider] = useState<'gemini' | 'openai_compat'>('gemini');
  const [byokKey, setByokKey] = useState('');
  const [byokBaseUrl, setByokBaseUrl] = useState('https://api.deepseek.com/v1');
  const [byokModel, setByokModel] = useState('deepseek-chat');

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const res = await fetchAddOnConfig();
      setConfig(res);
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

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard restriction
    }
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://xiaobai-ledger-peach.vercel.app';
  const webhookUrl = config?.webhook.token
    ? `${origin}/api/webhook/ingest?token=${config.webhook.token}`
    : `${origin}/api/webhook/ingest?token=YOUR_PERSONAL_TOKEN`;

  const iosApplePayJson = `{
  "amount": "[交易金額 / Amount]",
  "merchant": "[商戶名稱 / Merchant]",
  "card": "[卡片 / Card or Pass]"
}`;

  const iosLiveTextJson = `{
  "rawText": "[從影像擷取的文字 / Text from Image]"
}`;

  const androidMacroJson = `{
  "notificationText": "[not_title] [not_text]",
  "app": "[not_app_name]"
}`;

  async function handleToggleWebhook(nextEnabled: boolean) {
    setBusy(true);
    setError('');
    try {
      const res = await postAddOnAction({ action: 'toggle_webhook', enabled: nextEnabled });
      if (!res.ok) throw new Error(res.error || 'Failed');
      flash(
        nextEnabled
          ? lang === 'zh'
            ? '已授權啟用手機拍卡自動記賬連結！'
            : 'Phone Auto-Record webhook enabled!'
          : lang === 'zh'
            ? '已停用手機自動記賬連結（隨時可重新開啟）。'
            : 'Phone Auto-Record paused.'
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRotateWebhook() {
    setBusy(true);
    setError('');
    try {
      const res = await postAddOnAction({ action: 'generate_webhook_key' });
      if (!res.ok) throw new Error(res.error || 'Failed');
      flash(lang === 'zh' ? '已產生全新專屬密鑰，舊連結立即失效。' : 'New webhook key generated; old key revoked.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleTestWebhook() {
    setBusy(true);
    setError('');
    try {
      const res = await postAddOnAction({ action: 'test_webhook' });
      if (!res.ok) throw new Error(res.error || 'Failed');
      flash(
        lang === 'zh'
          ? '測試成功！已模擬寫入一筆 HK$12.50 港鐵紀錄（消耗 0 AI 配額）。'
          : 'Test succeeded! Logged a sample HK$12.50 MTR tap (0 AI quota used).'
      );
      await refresh();
      await onDataMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveByok(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await postAddOnAction({
        action: 'save_byok',
        provider: byokProvider,
        apiKey: byokKey,
        baseUrl: byokProvider === 'openai_compat' ? byokBaseUrl : undefined,
        modelName: byokProvider === 'openai_compat' ? byokModel : undefined,
      });
      if (!res.ok) throw new Error(res.error || 'Validation failed');
      setByokKey('');
      flash(
        lang === 'zh'
          ? '個人 AI 密鑰測試通過並已加密儲存！往後記賬完全使用你自己的免費額度。'
          : 'Personal AI key verified & encrypted! Your account now runs on your own quota.'
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveByok() {
    setBusy(true);
    setError('');
    try {
      const res = await postAddOnAction({ action: 'remove_byok' });
      if (!res.ok) throw new Error(res.error || 'Failed');
      flash(lang === 'zh' ? '已移除個人密鑰並切換回平台免費配額。' : 'Personal AI key removed.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="hk-card-lg w-full max-w-2xl max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: 'var(--accent-warn)',
                color: 'var(--accent-warn-text)',
                borderColor: 'var(--border-color)',
              }}
            >
              <Zap className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-black">
                {lang === 'zh' ? '進階附加功能（可選啟用）' : 'Optional Power Add-Ons'}
              </h2>
              <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {lang === 'zh'
                  ? '完全自願授權：設定手機拍卡自動記賬，或綁定個人免費 AI 密鑰解鎖無限額度。'
                  : '100% opt-in: link iPhone/Android payment automation or connect your own free AI key.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg cursor-pointer"
            style={{ backgroundColor: 'var(--bg-card-subtle)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2 Clean Section Tabs */}
        <div
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1.5px solid var(--border-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => setSection('auto')}
            className="py-2 rounded-lg text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: section === 'auto' ? 'var(--accent-primary)' : 'transparent',
              color: section === 'auto' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
            }}
          >
            <Smartphone className="w-4 h-4" />
            {lang === 'zh' ? '手機拍卡自動記賬' : 'Phone Auto-Record'}
          </button>
          <button
            type="button"
            onClick={() => setSection('byok')}
            className="py-2 rounded-lg text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: section === 'byok' ? 'var(--accent-primary)' : 'transparent',
              color: section === 'byok' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
            }}
          >
            <KeyRound className="w-4 h-4" />
            {lang === 'zh' ? '自備免費 AI 密鑰' : 'Own Free AI Key'}
          </button>
        </div>

        {toast && (
          <div
            className="px-3.5 py-2.5 rounded-xl text-xs font-black"
            style={{ backgroundColor: 'rgba(16,185,129,0.16)', color: 'var(--accent-primary)' }}
          >
            ✓ {toast}
          </div>
        )}
        {error && (
          <div
            className="px-3.5 py-2.5 rounded-xl text-xs font-black"
            style={{ backgroundColor: 'rgba(239,68,68,0.15)', color: 'var(--accent-danger)' }}
          >
            {error}
          </div>
        )}

        {loading && !config ? (
          <p className="text-xs text-center py-8 font-bold" style={{ color: 'var(--text-muted)' }}>
            {lang === 'zh' ? '載入設定中…' : 'Loading add-on settings…'}
          </p>
        ) : section === 'auto' && config ? (
          <div className="space-y-4">
            {/* Step 1: Opt-In Authorization & Personal Webhook URL */}
            <div className="hk-subtle p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black">
                    {lang === 'zh' ? '步驟 1：授權開啟個人自動記賬連結' : 'Step 1: Enable Your Private Auto-Record Link'}
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {lang === 'zh'
                      ? '只紀錄你手機授權傳送的消費；內置「常見香港商戶免 AI 引擎」，85% 拍卡消耗 0 AI 配額！'
                      : 'Only logs taps you authorize on your phone; 85%+ of HK merchants auto-categorize at 0 AI tokens!'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleWebhook(!config.webhook.enabled)}
                  className="hk-btn px-3.5 py-1.5 text-xs font-black"
                  style={{
                    backgroundColor: config.webhook.enabled
                      ? 'var(--accent-primary)'
                      : 'var(--bg-card)',
                    color: config.webhook.enabled
                      ? 'var(--accent-primary-text)'
                      : 'var(--text-main)',
                  }}
                >
                  {config.webhook.enabled
                    ? lang === 'zh'
                      ? '● 已啟用（點擊停用）'
                      : '● Enabled (Disable)'
                    : lang === 'zh'
                      ? '啟用手機自動記賬'
                      : 'Enable Auto-Record'}
                </button>
              </div>

              {config.webhook.enabled && config.webhook.token && (
                <div className="space-y-2 pt-1">
                  <label className="block text-[11px] font-bold">
                    {lang === 'zh'
                      ? '你的專屬 Webhook 網址（請勿外洩，可隨時一鍵重設）：'
                      : 'Your Private Webhook URL (keep private; rotatable anytime):'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={webhookUrl}
                      className="hk-input flex-1 px-2.5 py-1.5 text-[11px] font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => void copyText('url', webhookUrl)}
                      className="hk-btn px-3 py-1.5 text-xs font-black inline-flex items-center gap-1 shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-warn)',
                        color: 'var(--accent-warn-text)',
                      }}
                    >
                      {copiedId === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === 'url' ? (lang === 'zh' ? '已複製' : 'Copied') : lang === 'zh' ? '複製' : 'Copy'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTestWebhook()}
                      className="hk-btn px-3 py-1.5 text-xs font-black inline-flex items-center gap-1"
                      style={{
                        backgroundColor: 'var(--accent-primary)',
                        color: 'var(--accent-primary-text)',
                      }}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      {lang === 'zh' ? '發送測試拍卡 (HK$12.5 港鐵)' : 'Send Test Tap (HK$12.5 MTR)'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRotateWebhook()}
                      className="hk-btn px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1"
                      style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {lang === 'zh' ? '重新產生密鑰' : 'Rotate Key'}
                    </button>
                    <span className="text-[11px] font-bold ml-auto" style={{ color: 'var(--text-muted)' }}>
                      {lang === 'zh'
                        ? `累計自動記賬 ${config.webhook.totalTriggers} 次（免 AI：${config.webhook.zeroAiTriggers} 次）`
                        : `${config.webhook.totalTriggers} auto-logs (${config.webhook.zeroAiTriggers} zero-AI)`}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: OS Guided Setup Instructions */}
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-sm font-black">
                  {lang === 'zh' ? '步驟 2：選擇你的手機系統設定連結' : 'Step 2: Choose Your Phone Setup Guide'}
                </h3>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['ios', '🍎 iPhone (iOS)'],
                      ['android', '🤖 Android'],
                      ['screenshot', lang === 'zh' ? '📷 截圖識單' : '📷 Screenshot'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setGuideOs(id)}
                      className="px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer"
                      style={{
                        backgroundColor:
                          guideOs === id ? 'var(--accent-warn)' : 'var(--bg-card-subtle)',
                        color: guideOs === id ? 'var(--accent-warn-text)' : 'var(--text-main)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {guideOs === 'ios' && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <div className="hk-card p-3.5 space-y-2">
                    <p className="font-black text-sm">
                      {lang === 'zh'
                        ? '方法 A：Apple Pay 信用卡拍卡全自動記賬（最推薦）'
                        : 'Method A: Automatic Apple Pay Credit/Debit Card Taps'}
                    </p>
                    <ol className="list-decimal pl-5 space-y-1.5" style={{ color: 'var(--text-muted)' }}>
                      <li>
                        {lang === 'zh'
                          ? '打開 iPhone 內置的「捷徑 (Shortcuts)」App → 點底部「自動化 (Automation)」→ 右上角「+」→ 揀「交易 (Transaction)」。'
                          : 'Open Apple Shortcuts → Automation → "+" → choose "Transaction" (Wallet).'}
                      </li>
                      <li>
                        {lang === 'zh'
                          ? '剔選你要自動記賬的信用卡，並選擇「立即執行 (Run Immediately)」，按「下一步」→「新增空白自動化」。'
                          : 'Select your Apple Pay cards, choose "Run Immediately", tap Next → "New Blank Automation".'}
                      </li>
                      <li>
                        {lang === 'zh'
                          ? '加入動作「取得 URL 內容 (Get Contents of URL)」，貼上你上面的專屬 Webhook 網址。'
                          : 'Add action "Get Contents of URL" and paste your personal Webhook URL from Step 1.'}
                      </li>
                      <li>
                        {lang === 'zh'
                          ? '展開選項：方法選「POST」，要求內文選「JSON」，加入以下 3 個欄位並點擊每個值選擇「捷徑輸入 (Shortcut Input)」的對應項目（金額 / 商戶 / 卡片）：'
                          : 'Set Method = POST, Request Body = JSON, and map these 3 fields from Shortcut Input (Amount, Merchant, Card or Pass):'}
                      </li>
                    </ol>
                    <div className="relative">
                      <pre
                        className="p-2.5 rounded-lg text-[11px] font-mono overflow-x-auto"
                        style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                      >
                        {iosApplePayJson}
                      </pre>
                      <button
                        type="button"
                        onClick={() => void copyText('iosA', iosApplePayJson)}
                        className="absolute top-2 right-2 px-2 py-1 rounded text-[10px] font-bold border cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                      >
                        {copiedId === 'iosA' ? '✓' : lang === 'zh' ? '複製' : 'Copy'}
                      </button>
                    </div>
                  </div>

                  <div className="hk-card p-3.5 space-y-2">
                    <p className="font-black text-sm">
                      {lang === 'zh'
                        ? '方法 B：八達通 / PayMe / FPS「輕點背面兩下」零圖片配額記賬'
                        : 'Method B: Octopus / PayMe / FPS "Back Tap" (Zero Image Quota!)'}
                    </p>
                    <p style={{ color: 'var(--text-muted)' }}>
                      {lang === 'zh'
                        ? '因 Apple 限制，特快交通八達通拍閘機有時不會觸發「交易」自動化。你可建立一個 3 步捷徑並綁定至「設定 → 輔助使用 → 觸控 → 輕點背面」：'
                        : 'Since Apple restricts Express Transit Octopus triggers, build a 3-step Shortcut bound to Settings → Accessibility → Touch → Back Tap:'}
                    </p>
                    <ol className="list-decimal pl-5 space-y-1" style={{ color: 'var(--text-muted)' }}>
                      <li>{lang === 'zh' ? '動作 1：拍攝螢幕截圖 (Take Screenshot)' : 'Action 1: Take Screenshot'}</li>
                      <li>
                        {lang === 'zh'
                          ? '動作 2：從影像擷取文字 (Extract Text from Image) — 100% 在 iPhone 本地晶片辨識文字，0 圖片配額！'
                          : 'Action 2: Extract Text from Image — runs 100% on-device using Apple Live Text (0 image tokens!).'}
                      </li>
                      <li>
                        {lang === 'zh'
                          ? '動作 3：取得 URL 內容 (POST JSON 至你的專屬網址，欄位如下)：'
                          : 'Action 3: Get Contents of URL (POST JSON to your Webhook URL):'}
                      </li>
                    </ol>
                    <pre
                      className="p-2.5 rounded-lg text-[11px] font-mono overflow-x-auto"
                      style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                    >
                      {iosLiveTextJson}
                    </pre>
                  </div>
                </div>
              )}

              {guideOs === 'android' && (
                <div className="hk-card p-3.5 space-y-2 text-xs leading-relaxed">
                  <p className="font-black text-sm">
                    {lang === 'zh'
                      ? 'Android 用戶：Google Wallet / 八達通 App / 銀行通知全自動記賬'
                      : 'Android: Auto-Log Google Wallet / Octopus / Bank Notifications'}
                  </p>
                  <p style={{ color: 'var(--text-muted)' }}>
                    {lang === 'zh'
                      ? '使用免費 App「MacroDroid」（Google Play 下載），只授權監聽你指定的付款通知：'
                      : 'Use the free MacroDroid app from Google Play, restricted strictly to payment apps you choose:'}
                  </p>
                  <ol className="list-decimal pl-5 space-y-1.5" style={{ color: 'var(--text-muted)' }}>
                    <li>
                      {lang === 'zh'
                        ? '開啟 MacroDroid → 新增巨集 (Add Macro) → 觸發器 (Triggers) 選「裝置事件 → 收到通知 (Notification Received)」。'
                        : 'Open MacroDroid → Add Macro → Trigger: Device Events → Notification Received.'}
                    </li>
                    <li>
                      {lang === 'zh'
                        ? '只勾選你信任的付款 App（例如：Google Wallet、八達通 Octopus、PayMe、AlipayHK、滙豐／恒生／Mox／ZA Bank）。'
                        : 'Select ONLY your payment apps (e.g., Google Wallet, Octopus, PayMe, AlipayHK, HSBC/Mox/ZA).'}
                    </li>
                    <li>
                      {lang === 'zh'
                        ? '動作 (Actions) 選「網絡 → HTTP 要求 (HTTP Request)」，方法選 POST，貼上你的專屬 Webhook 網址，Content-Type 選 application/json，內文貼上：'
                        : 'Action: Web Interactions → HTTP Request (POST to your Webhook URL, Content-Type: application/json, Body):'}
                    </li>
                  </ol>
                  <div className="relative">
                    <pre
                      className="p-2.5 rounded-lg text-[11px] font-mono overflow-x-auto"
                      style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                    >
                      {androidMacroJson}
                    </pre>
                    <button
                      type="button"
                      onClick={() => void copyText('android', androidMacroJson)}
                      className="absolute top-2 right-2 px-2 py-1 rounded text-[10px] font-bold border cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                    >
                      {copiedId === 'android' ? '✓' : lang === 'zh' ? '複製' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              {guideOs === 'screenshot' && (
                <div className="hk-card p-3.5 space-y-2.5 text-xs leading-relaxed">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-sm inline-flex items-center gap-1.5">
                      <Camera className="w-4 h-4" />
                      {lang === 'zh' ? '對話列「📷 截圖識單」使用貼士' : 'In-App Screenshot Scan Tips'}
                    </span>
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-black"
                      style={{ backgroundColor: 'var(--accent-warn)', color: 'var(--accent-warn-text)' }}
                    >
                      {config.quotas.isUnlimited
                        ? lang === 'zh'
                          ? '今日額度：無上限'
                          : 'Quota: Unlimited'
                        : lang === 'zh'
                          ? `今日已用 ${config.quotas.screenshotsUsedToday} / ${config.quotas.dailyScreenshotLimit} 張`
                          : `Used ${config.quotas.screenshotsUsedToday} / ${config.quotas.dailyScreenshotLimit} today`}
                    </span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1.5" style={{ color: 'var(--text-muted)' }}>
                    <li>
                      {lang === 'zh'
                        ? '在「對話記賬」輸入列按 📷 圖示，直接上傳八達通 App 紀錄、PayMe、轉數快或餐廳收據截圖，一次過自動拆出多筆開支！'
                        : 'Tap 📷 in the Chat input bar to upload an Octopus App history, PayMe/FPS screen, or receipt — extracts multiple rows in one shot.'}
                    </li>
                    <li>
                      {lang === 'zh'
                        ? '系統會在你手機瀏覽器自動壓縮圖片至 ~55 KB 並於雲端記憶體即掃即棄（不佔用資料庫空間），亦會自動跳過同日同金額同商戶的重複紀錄。'
                        : 'Images are compressed locally to ~55 KB, processed strictly in RAM (never stored in DB), and deduplicated against existing entries.'}
                    </li>
                  </ul>
                </div>
              )}
            </div>

            {/* Recent Auto-Logged Entries */}
            {config.recentAutoLogs.length > 0 && (
              <div className="hk-subtle p-3.5 space-y-2">
                <p className="text-xs font-black">
                  {lang === 'zh' ? '最近 5 筆手機自動記賬紀錄' : 'Recent Auto-Logged Taps'}
                </p>
                <div className="space-y-1.5">
                  {config.recentAutoLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg"
                      style={{ backgroundColor: 'var(--bg-card)' }}
                    >
                      <span className="font-bold truncate">
                        {log.description}{' '}
                        <span className="opacity-65">
                          ({lang === 'zh' ? log.categoryNameZh : log.categoryNameEn} · {log.txDate})
                        </span>
                      </span>
                      <span className="font-black shrink-0" style={{ color: 'var(--accent-danger)' }}>
                        -{formatHkd(log.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : config ? (
          /* ==================================================================
             Section 2: Optional Bring Your Own Free AI Key (BYOK)
             ================================================================== */
          <div className="space-y-4">
            <div className="hk-subtle p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                  <h3 className="text-sm font-black">
                    {config.byok.enabled
                      ? lang === 'zh'
                        ? '已連接你的個人 AI 密鑰（無限額度 · 0 消耗公共配額）'
                        : 'Personal AI Key Active (Unlimited · 0% Shared Quota Used)'
                      : lang === 'zh'
                        ? '目前使用平台免費配額（可選綁定個人免費密鑰）'
                        : 'Currently Using Shared Free Quota (Optional Personal Key)'}
                  </h3>
                </div>
                {config.byok.enabled && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemoveByok()}
                    className="hk-btn px-3 py-1 text-xs font-bold inline-flex items-center gap-1"
                    style={{
                      backgroundColor: 'rgba(239,68,68,0.14)',
                      color: 'var(--accent-danger)',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {lang === 'zh' ? '移除個人密鑰' : 'Remove Key'}
                  </button>
                )}
              </div>
              {config.byok.enabled && (
                <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  {config.byok.provider === 'gemini' ? 'Google Gemini' : config.byok.modelName} ·{' '}
                  <code>{config.byok.keyPreview}</code>
                </p>
              )}
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {lang === 'zh'
                  ? '如平台公共免費額度滿額，或你想無限使用語音／截圖 AI，可花 1 分鐘免費申請自己的 Google Gemini API Key 並貼上。密鑰以 AES-256-GCM 加密保存，並經新加坡節點轉發（香港免 VPN）。'
                  : 'Connect your own free Google Gemini API key in 1 minute for unlimited personal voice, screenshot & chat AI (AES-256-GCM encrypted, routed via Singapore so HK users need no VPN).'}
              </p>
            </div>

            {/* 3-Step Free Gemini Key Guide */}
            <div className="hk-card p-3.5 space-y-1.5 text-xs">
              <p className="font-black text-sm">
                {lang === 'zh' ? '1 分鐘免費取得 Google Gemini API Key（免信用卡）' : 'Get a Free Google Gemini Key in 1 Minute (No Credit Card)'}
              </p>
              <ol className="list-decimal pl-5 space-y-1" style={{ color: 'var(--text-muted)' }}>
                <li>
                  {lang === 'zh' ? '打開 Google AI Studio：' : 'Open Google AI Studio: '}{' '}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-bold"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    https://aistudio.google.com/apikey
                  </a>
                </li>
                <li>
                  {lang === 'zh'
                    ? '登入你的 Google 賬戶 → 點擊「Create API key」→ 複製產生的密鑰（通常以 AIza 或 AQ. 開頭）。'
                    : 'Sign in with Google → click "Create API key" → copy the generated key (starts with AIza or AQ.).'}
                </li>
                <li>
                  {lang === 'zh'
                    ? '貼到下方欄位並按「測試並啟用密鑰」，成功後即刻享有個人獨立 AI 配額！'
                    : 'Paste it below and tap "Test & Activate Key" to switch immediately to your own quota!'}
                </li>
              </ol>
            </div>

            {/* BYOK Connect Form */}
            <form onSubmit={handleSaveByok} className="hk-card p-4 space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">
                  {lang === 'zh' ? 'AI 供應商' : 'AI Provider'}
                </label>
                <select
                  value={byokProvider}
                  onChange={(e) => setByokProvider(e.target.value as 'gemini' | 'openai_compat')}
                  className="hk-input w-full px-3 py-2 text-xs font-bold"
                >
                  <option value="gemini">
                    {lang === 'zh'
                      ? 'Google Gemini（免費推薦 · 支援語音 + 截圖 + 文字）'
                      : 'Google Gemini (Free Recommended · Voice + Screenshot + Text)'}
                  </option>
                  <option value="openai_compat">
                    {lang === 'zh'
                      ? 'DeepSeek / OpenAI / Groq 相容密鑰（僅支援文字記賬）'
                      : 'DeepSeek / OpenAI / Groq Compatible (Text Only)'}
                  </option>
                </select>
              </div>

              {byokProvider === 'openai_compat' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold mb-1">Base URL</label>
                    <input
                      type="url"
                      value={byokBaseUrl}
                      onChange={(e) => setByokBaseUrl(e.target.value)}
                      className="hk-input w-full px-3 py-2 text-xs font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Model Name</label>
                    <input
                      type="text"
                      value={byokModel}
                      onChange={(e) => setByokModel(e.target.value)}
                      className="hk-input w-full px-3 py-2 text-xs font-mono"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1">
                  {lang === 'zh' ? '貼上你的 API Key' : 'Paste Your API Key'}
                </label>
                <input
                  type="password"
                  value={byokKey}
                  onChange={(e) => setByokKey(e.target.value)}
                  placeholder={byokProvider === 'gemini' ? 'AIza... or AQ....' : 'sk-...'}
                  className="hk-input w-full px-3 py-2 text-xs font-mono"
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                  <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                  {lang === 'zh' ? 'AES-256-GCM 加密儲存，僅用於你的賬戶' : 'Encrypted with AES-256-GCM, private to your account'}
                </span>
                <button
                  type="submit"
                  disabled={busy || !byokKey.trim()}
                  className="hk-btn px-4 py-2 text-xs font-black"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-primary-text)',
                  }}
                >
                  {busy
                    ? lang === 'zh'
                      ? '連線測試中…'
                      : 'Testing key…'
                    : lang === 'zh'
                      ? '測試並啟用密鑰'
                      : 'Test & Activate Key'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
