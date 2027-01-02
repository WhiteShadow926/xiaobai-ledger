import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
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

type ByokPresetId = 'vertex_gemini' | 'openrouter' | 'zhipu_glm' | 'siliconflow' | 'custom';

interface ByokPreset {
  id: ByokPresetId;
  provider: 'gemini' | 'openai_compat';
  baseUrl?: string;
  modelName?: string;
  titleZh: string;
  titleEn: string;
  badgeZh: string;
  badgeEn: string;
  hkVpnZh: string;
  hkVpnEn: string;
  freeRuleZh: string;
  freeRuleEn: string;
  featuresZh: string;
  featuresEn: string;
  tradeoffZh: string;
  tradeoffEn: string;
  signupUrl: string;
  signupLabel: string;
  keyPlaceholder: string;
  stepsZh: string[];
  stepsEn: string[];
}

const BYOK_PRESETS: ByokPreset[] = [
  {
    id: 'vertex_gemini',
    provider: 'gemini',
    titleZh: '方案 1：Google Vertex AI / Gemini',
    titleEn: 'Option 1: Google Vertex AI / Gemini',
    badgeZh: '全功能最強 · 支援語音+截圖',
    badgeEn: 'Full Features · Voice + Shots',
    hkVpnZh: '✅ 香港免 VPN（經 Vertex AI）',
    hkVpnEn: '✅ HK No-VPN (via Vertex AI)',
    freeRuleZh: '免信用卡，Google Express 一般提供 90 日免費試用額度（外地 AIza Key 則永久免費）',
    freeRuleEn: 'No credit card; Express Mode free tier (~90 days), or AIza free tier outside HK',
    featuresZh: '✅ 文字 / 微信語音 · ✅ 內置咪高峰錄音 (🎙️) · ✅ 截圖識單 (📷) · ✅ 拍卡分類',
    featuresEn: '✅ Text · ✅ In-App Audio Mic (🎙️) · ✅ Screenshots (📷) · ✅ Auto-Tap',
    tradeoffZh: '唯一同時支援「網頁內置 🎙️ 原生粵語錄音 + 📷 截圖 + 文字」的全能方案；香港無 VPN 請務必經下方 Google Cloud Vertex AI 入口申請 AQ. 開頭密鑰（切勿直接開 aistudio.google.com）。',
    tradeoffEn: 'Only option supporting all 3: in-app 🎙️ voice recording, 📷 screenshots, and text. In HK without VPN, use Vertex AI Express Mode below (not aistudio.google.com) to get an AQ. key.',
    signupUrl: 'https://console.cloud.google.com/vertex-ai/studio',
    signupLabel: 'console.cloud.google.com/vertex-ai/studio',
    keyPlaceholder: 'AQ.... 或 AIza...',
    stepsZh: [
      '香港用戶免 VPN 直接打開上方 Google Cloud Vertex AI Studio 並用普通 Gmail 登入。',
      '點擊啟用免費「Express Mode（快速體驗模式）」（毋須綁定信用卡）。',
      '於 API Keys 頁面點擊「Create API Key」，複製以 AQ. 開頭的密鑰並貼到下方（若你已有海外申請的 AIza... 密鑰亦同樣適用）。',
    ],
    stepsEn: [
      'Open Google Cloud Vertex AI Studio above (works directly in HK without VPN) and sign in with Gmail.',
      'Enable free "Express Mode" (no credit card required).',
      'Click "Create API Key", copy the AQ. key (or an existing AIza... key), and paste it below.',
    ],
  },
  {
    id: 'openrouter',
    provider: 'openai_compat',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelName: 'openrouter/free',
    titleZh: '方案 2：OpenRouter 免費自動路由',
    titleEn: 'Option 2: OpenRouter Free Router',
    badgeZh: '30 秒 Google 登入 · 永久免費',
    badgeEn: '30s Google Login · Free Forever',
    hkVpnZh: '✅ 香港免 VPN · 免電話',
    hkVpnEn: '✅ HK No-VPN · No Phone',
    freeRuleZh: '$0 永久免費（自動切換免費模型，每日約 50 次請求，免信用卡）',
    freeRuleEn: '$0 forever on openrouter/free (~50 req/day, no credit card)',
    featuresZh: '✅ 文字 / 微信語音 · ✅ 截圖識單 (📷) · ⚪ 語音請用微信輸入法鍵盤',
    featuresEn: '✅ Text · ✅ Screenshots (📷) · ⚪ Use WeChat Keyboard for voice',
    tradeoffZh: '申請最簡單（Google 一鍵登入、無須電話及信用卡、永久不過期），支援文字與截圖識單；但不支援網頁內置 🎙️ 原生錄音掣（用手機微信輸入法語音轉字即完美解決），高峰期回應偶爾稍慢 1–2 秒。',
    tradeoffEn: 'Easiest 30-second sign-up with Google (never expires, supports text + screenshots). Does not support raw 🎙️ audio uploads—use WeChat Keyboard voice dictation instead.',
    signupUrl: 'https://openrouter.ai/settings/keys',
    signupLabel: 'openrouter.ai/settings/keys',
    keyPlaceholder: 'sk-or-v1-...',
    stepsZh: [
      '香港免 VPN 打開上方 OpenRouter 連結，按「Sign in with Google」一鍵登入。',
      '點擊「Create Key」，隨便填個名稱（如 xiaobai），毋須充值或綁卡。',
      '複製以 sk-or-v1- 開頭的密鑰並貼到下方（系統已自動配置 openrouter/free 免費路由）。',
    ],
    stepsEn: [
      'Open OpenRouter above (no VPN in HK) and click "Sign in with Google".',
      'Click "Create Key", give it any name (no billing needed).',
      'Copy the sk-or-v1-... key and paste it below (auto-configured to openrouter/free).',
    ],
  },
  {
    id: 'zhipu_glm',
    provider: 'openai_compat',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    modelName: 'glm-4-flash',
    titleZh: '方案 3：智譜 BigModel (GLM-4-Flash)',
    titleEn: 'Option 3: Zhipu BigModel (GLM-4-Flash)',
    badgeZh: '香港極速直連 · 官方永久免費',
    badgeEn: 'Fast HK Direct · Free Forever',
    hkVpnZh: '✅ 香港免 VPN (+852 手機/電郵)',
    hkVpnEn: '✅ HK No-VPN (+852 / Email)',
    freeRuleZh: '$0 官方永久免費（GLM-4-Flash 文字 + 自動切換 GLM-4V-Flash 截圖，無 90 日期限）',
    freeRuleEn: '$0 permanently free (GLM-4-Flash text + auto GLM-4V-Flash vision screenshots)',
    featuresZh: '✅ 文字 / 微信語音 · ✅ 截圖識單 (📷 自動切換免費視覺模型) · ⚪ 語音請用微信輸入法',
    featuresEn: '✅ Text · ✅ Screenshots (📷 auto GLM-4V-Flash) · ⚪ Use WeChat Keyboard for voice',
    tradeoffZh: '香港直連速度極快且官方永久免費、中文與廣東話口語理解優秀，文字同截圖都免費支援；唯一差異係不支援網頁內置 🎙️ 錄音掣（同樣配合免費微信輸入法鍵盤語音即可）。',
    tradeoffEn: 'Very fast direct HK connection, permanently free with great Chinese/Cantonese parsing and automatic free vision for screenshots. Use WeChat Keyboard for voice.',
    signupUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    signupLabel: 'open.bigmodel.cn/usercenter/apikeys',
    keyPlaceholder: 'xxxxxxxxxxxxxxxx.xxxxxxxx',
    stepsZh: [
      '香港免 VPN 打開上方智譜開放平台，用香港手機號 (+852) 或電郵免費註冊登入。',
      '在「API Keys」頁面點擊「添加新的 API Key」並複製整串密鑰（中間含有一點 .）。',
      '貼到下方按測試即可（系統已預設永久免費 glm-4-flash，上傳截圖時會自動切換免費 glm-4v-flash）。',
    ],
    stepsEn: [
      'Open Zhipu BigModel above (no VPN in HK) and register with email or HK +852 mobile.',
      'In API Keys, click "Add new API Key" and copy the full key string.',
      'Paste it below (auto-configured to free glm-4-flash + glm-4v-flash for screenshots).',
    ],
  },
  {
    id: 'siliconflow',
    provider: 'openai_compat',
    baseUrl: 'https://api.siliconflow.cn/v1',
    modelName: 'Qwen/Qwen2.5-7B-Instruct',
    titleZh: '方案 4：SiliconFlow 硅基流動 (Qwen 免費)',
    titleEn: 'Option 4: SiliconFlow (Free Qwen)',
    badgeZh: '永久免費開源千問 · 純文字輕量',
    badgeEn: 'Free Open-Source Qwen · Text Only',
    hkVpnZh: '✅ 香港免 VPN 直連',
    hkVpnEn: '✅ HK No-VPN Direct',
    freeRuleZh: '$0 永久免費開源模型（Qwen2.5-7B-Instruct）',
    freeRuleEn: '$0 forever free open-source model (Qwen2.5-7B-Instruct)',
    featuresZh: '✅ 文字 / 微信語音 · ❌ 不支援內置 🎙️ 錄音 · ❌ 不支援 📷 截圖',
    featuresEn: '✅ Text + WeChat Dictation · ❌ No 🎙️ Audio · ❌ No 📷 Screenshots',
    tradeoffZh: '穩定、永久免費的開源中文模型，適合只需要打字及微信輸入法語音轉字的輕量記賬用戶。',
    tradeoffEn: 'Fast, permanently free open-source Chinese model—best for pure text and WeChat Keyboard dictation users.',
    signupUrl: 'https://cloud.siliconflow.cn/account/ak',
    signupLabel: 'cloud.siliconflow.cn/account/ak',
    keyPlaceholder: 'sk-...',
    stepsZh: [
      '香港免 VPN 打開上方 SiliconFlow 控制台並免費註冊登入。',
      '點擊「新建 API 密鑰」，複製以 sk- 開頭的密鑰。',
      '貼到下方按「測試並啟用密鑰」即可完成。',
    ],
    stepsEn: [
      'Open SiliconFlow Console above (no VPN in HK) and sign up for free.',
      'Create a new API Key (starts with sk-).',
      'Paste it below and tap "Test & Activate Key".',
    ],
  },
  {
    id: 'custom',
    provider: 'openai_compat',
    baseUrl: 'https://api.deepseek.com/v1',
    modelName: 'deepseek-chat',
    titleZh: '方案 5：DeepSeek / OpenAI / 自訂接口',
    titleEn: 'Option 5: DeepSeek / OpenAI / Custom API',
    badgeZh: '進階自訂 · 超低價付費或自建',
    badgeEn: 'Advanced · DeepSeek / Custom',
    hkVpnZh: 'DeepSeek 香港免 VPN（OpenAI/Groq 需視地區）',
    hkVpnEn: 'DeepSeek works in HK without VPN',
    freeRuleZh: '按量計費（DeepSeek 充值 HK$10 可記賬數千次；或填你自己的中轉站）',
    freeRuleEn: 'Pay-as-you-go (e.g. HK$10 on DeepSeek lasts thousands of logs) or custom endpoint',
    featuresZh: '✅ 文字 / 微信語音 · 支援 Vision 模型時亦可 📷 截圖',
    featuresEn: '✅ Text · 📷 Screenshots if you choose a Vision model',
    tradeoffZh: '適合已有 DeepSeek、OpenAI 或自建 OpenAI 相容接口的進階用戶，可自由填寫 Base URL 與 Model 名稱。',
    tradeoffEn: 'For advanced users who already have a DeepSeek, OpenAI, or self-hosted OpenAI-compatible API.',
    signupUrl: 'https://platform.deepseek.com/api_keys',
    signupLabel: 'platform.deepseek.com/api_keys',
    keyPlaceholder: 'sk-...',
    stepsZh: [
      '前往你的 AI 供應商（如 DeepSeek 開放平台）建立 API Key。',
      '確認或修改下方的 Base URL 與 Model Name（已預設 DeepSeek 官方參數）。',
      '貼上 API Key 並點擊「測試並啟用密鑰」。',
    ],
    stepsEn: [
      'Create an API key from your preferred provider (e.g. DeepSeek).',
      'Confirm or edit the Base URL and Model Name below.',
      'Paste your API Key and click "Test & Activate Key".',
    ],
  },
];

export function AddOnsModal({ lang, onClose, onDataMutated }: AddOnsModalProps) {
  const [section, setSection] = useState<'auto' | 'byok'>('auto');
  const [guideOs, setGuideOs] = useState<'ios' | 'android' | 'screenshot'>('ios');

  const [config, setConfig] = useState<AddOnConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // BYOK preset state
  const [selectedPresetId, setSelectedPresetId] = useState<ByokPresetId>('vertex_gemini');
  const [byokKey, setByokKey] = useState('');
  const [customBaseUrl, setCustomBaseUrl] = useState('https://api.deepseek.com/v1');
  const [customModel, setCustomModel] = useState('deepseek-chat');

  const activePreset =
    BYOK_PRESETS.find((p) => p.id === selectedPresetId) || BYOK_PRESETS[0];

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
      const isCustom = activePreset.id === 'custom';
      const res = await postAddOnAction({
        action: 'save_byok',
        provider: activePreset.provider,
        apiKey: byokKey,
        baseUrl:
          activePreset.provider === 'openai_compat'
            ? isCustom
              ? customBaseUrl
              : activePreset.baseUrl
            : undefined,
        modelName:
          activePreset.provider === 'openai_compat'
            ? isCustom
              ? customModel
              : activePreset.modelName
            : undefined,
      });
      if (!res.ok) throw new Error(res.error || 'Validation failed');
      setByokKey('');
      flash(
        lang === 'zh'
          ? `已成功綁定「${activePreset.titleZh}」！往後記賬完全使用你自己的額度，0 消耗公共配額。`
          : `Connected "${activePreset.titleEn}"! Your account now runs exclusively on your own quota.`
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
        className="hk-card-lg w-full max-w-3xl max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 animate-pop-in"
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
                  ? '完全自願授權：設定手機拍卡自動記賬，或選用 5 種香港免 VPN 自備 AI 密鑰方案。'
                  : '100% opt-in: link iPhone/Android payment automation or connect your own HK VPN-free AI key.'}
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
            {lang === 'zh' ? '自備免費 AI 密鑰 (5 方案)' : 'Own AI Key (5 Options)'}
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
             Section 2: 5 Clear HK VPN-Free BYOK Options + Comparison Guide
             ================================================================== */
          <div className="space-y-4">
            {/* Current Status Banner */}
            <div className="hk-subtle p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                  <h3 className="text-sm font-black">
                    {config.byok.enabled
                      ? lang === 'zh'
                        ? '已啟用你的個人 AI 密鑰（不限次數 · 不消耗公共額度）'
                        : 'Personal AI Key Active (Unlimited · 0% Shared Quota Used)'
                      : lang === 'zh'
                        ? '目前使用平台免費配額（可選綁定以下任一香港免 VPN 個人密鑰）'
                        : 'Using Shared Free Quota (Optional: Pick Any HK VPN-Free Key Below)'}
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
                  {config.byok.provider === 'gemini'
                    ? 'Google Vertex AI / Gemini'
                    : `${config.byok.modelName || 'OpenAI-Compat'} (${config.byok.baseUrl || ''})`}{' '}
                  · <code>{config.byok.keyPreview}</code>
                </p>
              )}
            </div>

            {/* At-a-Glance Comparison Matrix */}
            <div className="hk-card p-3.5 space-y-2">
              <h4 className="text-xs font-black">
                {lang === 'zh'
                  ? '香港免 VPN 各方案分別一覽（點擊下方方案即時查看申請教學）'
                  : 'Quick Comparison of HK VPN-Free AI Key Options'}
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                      <th className="py-1.5 pr-2 font-black">{lang === 'zh' ? '方案' : 'Option'}</th>
                      <th className="py-1.5 pr-2 font-black">{lang === 'zh' ? '免費政策' : 'Free Terms'}</th>
                      <th className="py-1.5 pr-2 font-black">{lang === 'zh' ? '文字 / 微信語音' : 'Text'}</th>
                      <th className="py-1.5 pr-2 font-black">{lang === 'zh' ? '截圖 📷' : 'Shots 📷'}</th>
                      <th className="py-1.5 font-black">{lang === 'zh' ? '網頁錄音 🎙️' : 'Mic 🎙️'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    <tr>
                      <td className="py-1.5 pr-2 font-black">1. Vertex AI / Gemini</td>
                      <td className="py-1.5 pr-2">{lang === 'zh' ? '90日免費試用' : '~90d Express'}</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5">✅</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 pr-2 font-black">2. OpenRouter</td>
                      <td className="py-1.5 pr-2">{lang === 'zh' ? '$0 永久免費' : '$0 Forever'}</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5">{lang === 'zh' ? '用微信鍵盤' : 'WeChat KB'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 pr-2 font-black">3. 智譜 GLM</td>
                      <td className="py-1.5 pr-2">{lang === 'zh' ? '$0 永久免費' : '$0 Forever'}</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5">{lang === 'zh' ? '用微信鍵盤' : 'WeChat KB'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 pr-2 font-black">4. SiliconFlow Qwen</td>
                      <td className="py-1.5 pr-2">{lang === 'zh' ? '$0 永久免費' : '$0 Forever'}</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5 pr-2">❌</td>
                      <td className="py-1.5">{lang === 'zh' ? '用微信鍵盤' : 'WeChat KB'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 pr-2 font-black">5. DeepSeek / 自訂</td>
                      <td className="py-1.5 pr-2">{lang === 'zh' ? '超低按量計費' : 'Pay-as-you-go'}</td>
                      <td className="py-1.5 pr-2">✅</td>
                      <td className="py-1.5 pr-2">{lang === 'zh' ? '視乎模型' : 'Model dep.'}</td>
                      <td className="py-1.5">{lang === 'zh' ? '用微信鍵盤' : 'WeChat KB'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 5 One-Tap Preset Selector Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {BYOK_PRESETS.map((preset) => {
                const selected = preset.id === selectedPresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setSelectedPresetId(preset.id);
                      setError('');
                    }}
                    className="p-3 rounded-xl text-left border transition cursor-pointer space-y-1"
                    style={{
                      backgroundColor: selected ? 'var(--bg-card)' : 'var(--bg-card-subtle)',
                      borderColor: selected ? 'var(--accent-primary)' : 'var(--border-subtle)',
                      boxShadow: selected ? '0 0 0 2px var(--accent-primary)' : 'none',
                    }}
                  >
                    <p className="text-xs font-black leading-snug">
                      {lang === 'zh' ? preset.titleZh : preset.titleEn}
                    </p>
                    <span
                      className="inline-block text-[10px] font-black px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: selected ? 'var(--accent-warn)' : 'var(--bg-card)',
                        color: selected ? 'var(--accent-warn-text)' : 'var(--text-muted)',
                      }}
                    >
                      {lang === 'zh' ? preset.badgeZh : preset.badgeEn}
                    </span>
                    <p className="text-[10px] font-bold" style={{ color: 'var(--text-muted)' }}>
                      {lang === 'zh' ? preset.hkVpnZh : preset.hkVpnEn}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Tailored Step-by-Step Instructions for Selected Preset */}
            <div className="hk-card p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-black">
                  {lang === 'zh' ? activePreset.titleZh : activePreset.titleEn}
                </p>
                <a
                  href={activePreset.signupUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hk-btn px-3 py-1 text-[11px] font-black inline-flex items-center gap-1"
                  style={{
                    backgroundColor: 'var(--accent-warn)',
                    color: 'var(--accent-warn-text)',
                  }}
                >
                  {lang === 'zh' ? '打開官方申請頁面' : 'Open Official Key Page'}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <p className="font-bold" style={{ color: 'var(--accent-primary)' }}>
                {lang === 'zh' ? activePreset.featuresZh : activePreset.featuresEn}
              </p>

              <p className="leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                <strong>{lang === 'zh' ? '方案特點與差異：' : 'Difference & Trade-offs: '}</strong>
                {lang === 'zh' ? activePreset.tradeoffZh : activePreset.tradeoffEn}
              </p>

              <div className="hk-subtle p-3 space-y-1">
                <p className="font-black">
                  {lang === 'zh' ? '申請步驟（免 VPN）：' : 'Setup Steps (No VPN Needed):'}
                </p>
                <ol className="list-decimal pl-5 space-y-1" style={{ color: 'var(--text-muted)' }}>
                  {(lang === 'zh' ? activePreset.stepsZh : activePreset.stepsEn).map((st) => (
                    <li key={st}>{st}</li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Paste Key & Activate Form */}
            <form onSubmit={handleSaveByok} className="hk-card p-4 space-y-3">
              {activePreset.id === 'custom' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold mb-1">Base URL</label>
                    <input
                      type="url"
                      value={customBaseUrl}
                      onChange={(e) => setCustomBaseUrl(e.target.value)}
                      className="hk-input w-full px-3 py-2 text-xs font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Model Name</label>
                    <input
                      type="text"
                      value={customModel}
                      onChange={(e) => setCustomModel(e.target.value)}
                      className="hk-input w-full px-3 py-2 text-xs font-mono"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1">
                  {lang === 'zh'
                    ? `貼上你的「${activePreset.titleZh}」API Key`
                    : `Paste Your "${activePreset.titleEn}" API Key`}
                </label>
                <input
                  type="password"
                  value={byokKey}
                  onChange={(e) => setByokKey(e.target.value)}
                  placeholder={activePreset.keyPlaceholder}
                  className="hk-input w-full px-3 py-2 text-xs font-mono"
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                  <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                  {lang === 'zh'
                    ? 'AES-256-GCM 加密保存 · 經新加坡節點安全轉發'
                    : 'AES-256-GCM encrypted · routed securely via Singapore'}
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
                      ? '測試並啟用此密鑰'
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
