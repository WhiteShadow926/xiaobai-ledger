import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Edit3,
  HelpCircle,
  Keyboard,
  Mic,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { formatHkd, getPaymentLabel, QUICK_EXAMPLES, UI_TEXT } from '../data/hkPreset';
import type {
  ChatMessage,
  Lang,
  LanguageHint,
  Transaction,
} from '../types/ledger';
import { compressScreenshotToJpeg } from '../utils/imageCompressor';
import { CategoryIcon, XiaoBaiMascot } from './HkIcons';

interface ChatLedgerTabProps {
  lang: Lang;
  mascotMuted: boolean;
  isSandbox: boolean;
  messages: ChatMessage[];
  transactions: Transaction[];
  processing: boolean;
  onSubmitText: (text: string, mode: 'chat' | 'voice') => Promise<void>;
  onSubmitAudio: (audioBase64: string, mimeType: string, languageHint: LanguageHint) => Promise<void>;
  onSubmitImage: (imageBase64: string, mimeType: string, sizeKb: number) => Promise<void>;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getWebSpeechConstructor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Audio read error'));
    reader.readAsDataURL(blob);
  });
}

export function ChatLedgerTab({
  lang,
  mascotMuted,
  isSandbox,
  messages,
  transactions,
  processing,
  onSubmitText,
  onSubmitAudio,
  onSubmitImage,
  onEditTransaction,
  onDeleteTransaction,
}: ChatLedgerTabProps) {
  const t = UI_TEXT[lang];
  const [draft, setDraft] = useState('');
  const [inputMode, setInputMode] = useState<'keyboard' | 'voice'>('keyboard');
  const [languageHint, setLanguageHint] = useState<LanguageHint>('auto');
  const [isComposing, setIsComposing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState('');
  const [showWechatTip, setShowWechatTip] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const speechTranscriptRef = useRef('');
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function handleImagePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || processing) return;
    setVoiceError('');
    try {
      const compressed = await compressScreenshotToJpeg(file, 1024, 0.72);
      await onSubmitImage(compressed.base64, compressed.mimeType, compressed.sizeKb);
    } catch {
      setVoiceError(
        lang === 'zh'
          ? '圖片讀取失敗，請重試選擇 PNG/JPG 截圖。'
          : 'Failed to read image; please try a PNG or JPG screenshot.'
      );
    }
  }

  const txById = new Map(transactions.map((tx) => [tx.id, tx]));

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, processing]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  async function handleSendText(textOverride?: string) {
    const clean = (textOverride ?? draft).trim();
    if (!clean || processing) return;
    setDraft('');
    await onSubmitText(clean, 'chat');
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !isComposing && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSendText();
    }
  }

  async function startRecording() {
    setVoiceError('');
    cancelledRef.current = false;
    setRecordSeconds(0);

    // In Local Sandbox (no cloud Groq/Gemini key yet), use browser Web Speech API directly when supported
    if (isSandbox) {
      const SpeechCtor = getWebSpeechConstructor();
      if (SpeechCtor) {
        try {
          const recognition = new SpeechCtor();
          recognition.lang =
            languageHint === 'en' ? 'en-US' : languageHint === 'cmn' ? 'zh-CN' : 'zh-HK';
          recognition.interimResults = false;
          recognition.continuous = true;
          speechTranscriptRef.current = '';
          recognition.onresult = (event) => {
            let full = '';
            for (let i = 0; i < event.results.length; i += 1) {
              full += event.results[i][0]?.transcript || '';
            }
            speechTranscriptRef.current = full.trim();
          };
          recognition.onerror = () => {
            setVoiceError(
              lang === 'zh'
                ? '瀏覽器語音識別未能收音，你亦可切換鍵盤使用微信輸入法語音！'
                : 'Browser speech recognition failed — you can also use WeChat Keyboard dictation!'
            );
          };
          recognition.onend = () => {
            setRecording(false);
            if (timerRef.current) window.clearInterval(timerRef.current);
            const captured = speechTranscriptRef.current.trim();
            if (!cancelledRef.current && captured) {
              void onSubmitText(captured, 'voice');
            }
          };
          speechRef.current = recognition;
          recognition.start();
          setRecording(true);
          timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
          return;
        } catch {
          // Fall through to MediaRecorder
        }
      }
      setVoiceError(
        lang === 'zh'
          ? '本地預覽模式建議直接打字或用微信輸入法語音；綁定免費 Groq/Gemini 密鑰後即可啟用全平台雲端 AI 粵語錄音！'
          : 'In Local Preview, type or use WeChat Keyboard dictation; cloud AI voice activates once Groq/Gemini keys are linked!'
      );
      return;
    }

    // Cloud Mode: Record crisp compressed audio (WebM Opus on Chrome/Android, MP4 on iOS Safari)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setVoiceError(
        lang === 'zh'
          ? '此瀏覽器不支援錄音，建議直接用微信輸入法鍵盤語音輸入！'
          : 'Audio recording not supported in this browser; please use WeChat Keyboard voice dictation!'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = preferredTypes.find((mt) => MediaRecorder.isTypeSupported(mt)) || '';

      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 32000,
      });

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        if (timerRef.current) window.clearInterval(timerRef.current);
        setRecording(false);

        if (cancelledRef.current || chunksRef.current.length === 0) return;

        const actualType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: actualType });
        const base64 = await blobToBase64(blob);
        await onSubmitAudio(base64, actualType, languageHint);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setVoiceError(
        lang === 'zh'
          ? '未能存取咪高峰權限，請在瀏覽器允許麥克風或改用微信輸入法語音。'
          : 'Microphone permission denied. Allow mic access or use WeChat Keyboard dictation.'
      );
    }
  }

  function stopRecording(cancel = false) {
    cancelledRef.current = cancel;
    if (speechRef.current) {
      speechRef.current.stop();
      speechRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    if (timerRef.current) window.clearInterval(timerRef.current);
  }

  return (
    <div className="flex flex-col h-[calc(100dvh-165px)] min-h-[460px]">
      {/* Chat Timeline */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-1 pb-4">
        {/* Welcome Bubble */}
        <div className="flex items-start gap-2.5 animate-pop-in">
          <XiaoBaiMascot className="w-10 h-10 shrink-0" />
          <div className="hk-card p-3.5 max-w-[88%]">
            <p className="text-sm font-bold leading-relaxed">{t.mascotWelcome}</p>
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {QUICK_EXAMPLES[lang].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={processing}
                  onClick={() => void handleSendText(sample)}
                  className="text-left text-xs font-bold px-2.5 py-1.5 rounded-lg border transition hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-card-subtle)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-main)',
                  }}
                >
                  “{sample}”
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Conversation Messages */}
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const linkedTxs = msg.transactionIds
            .map((id) => txById.get(id))
            .filter((x): x is Transaction => Boolean(x));

          if (isUser) {
            return (
              <div key={msg.id} className="flex justify-end animate-pop-in">
                <div
                  className="max-w-[82%] px-3.5 py-2.5 rounded-2xl rounded-tr-sm text-sm font-bold border"
                  style={{
                    backgroundColor: 'var(--bg-user-bubble)',
                    color: 'var(--text-user-bubble)',
                    borderColor: 'var(--border-color)',
                    boxShadow: 'var(--shadow-btn)',
                  }}
                >
                  {msg.inputMode === 'voice' && (
                    <span className="inline-flex items-center gap-1 text-[11px] opacity-80 mr-1.5">
                      <Mic className="w-3 h-3" />
                      {lang === 'zh' ? '語音' : 'Voice'}
                    </span>
                  )}
                  {msg.inputMode === 'screenshot' && (
                    <span className="inline-flex items-center gap-1 text-[11px] opacity-80 mr-1.5">
                      <Camera className="w-3 h-3" />
                      {lang === 'zh' ? '截圖' : 'Screenshot'}
                    </span>
                  )}
                  {msg.content}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex items-start gap-2.5 animate-pop-in">
              <XiaoBaiMascot className="w-9 h-9 shrink-0 mt-0.5" />
              <div className="flex-1 max-w-[90%] space-y-2">
                {(!mascotMuted || linkedTxs.length === 0) && (
                  <div className="hk-card px-3.5 py-2.5 inline-block">
                    <p className="text-sm font-bold leading-snug">{msg.content}</p>
                    {msg.provider && (
                      <div className="mt-1 flex items-center gap-1 text-[10px] font-bold opacity-65">
                        <Sparkles className="w-3 h-3" />
                        <span>
                          {msg.provider === 'groq'
                            ? 'Groq Whisper + Llama AI'
                            : msg.provider === 'gemini'
                              ? 'Gemini 3.5 Flash AI'
                              : msg.provider === 'byok_openai'
                                ? 'Custom BYOK AI'
                                : lang === 'zh'
                                  ? '港式本地智能分析'
                                  : 'Local HK Smart Parser'}
                        </span>
                        {msg.keySource === 'user_byok' && (
                          <span className="ml-1 px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                            🔑 {lang === 'zh' ? '個人密鑰' : 'Own Key'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Editable Receipt Cards */}
                {linkedTxs.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {linkedTxs.map((tx) => (
                      <div
                        key={tx.id}
                        className="hk-card p-3 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0 border"
                              style={{
                                backgroundColor: tx.colorHex,
                                borderColor: 'var(--border-color)',
                              }}
                            >
                              <CategoryIcon iconKey={tx.iconKey} className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-black truncate">{tx.description}</p>
                              <p className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
                                {lang === 'zh' ? tx.categoryNameZh : tx.categoryNameEn} · {tx.txDate}
                              </p>
                            </div>
                          </div>
                          <span
                            className="text-sm font-black shrink-0"
                            style={{
                              color:
                                tx.type === 'income'
                                  ? 'var(--accent-primary)'
                                  : 'var(--accent-danger)',
                            }}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {formatHkd(tx.amount)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: 'var(--bg-card-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {getPaymentLabel(tx.paymentMethod, lang)}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-md hover:opacity-80 cursor-pointer"
                              style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                            >
                              <Edit3 className="w-3 h-3" />
                              {t.edit}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-md hover:opacity-80 cursor-pointer"
                              style={{
                                backgroundColor: 'rgba(239,68,68,0.12)',
                                color: 'var(--accent-danger)',
                              }}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {processing && (
          <div className="flex items-center gap-2.5 animate-pop-in">
            <XiaoBaiMascot className="w-9 h-9 animate-bounce" />
            <div className="hk-card px-3.5 py-2 text-xs font-bold">
              {lang === 'zh' ? '小白掌櫃計緊數兼分類中…' : 'XiaoBai is parsing & categorizing…'}
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Bottom Sticky Chat & Voice Input Dock */}
      <div className="hk-card p-3 mt-1 space-y-2">
        {/* Top helper bar: WeChat Input Tip + Language Hint */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowWechatTip(true)}
            className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-full cursor-pointer"
            style={{
              backgroundColor: 'rgba(16, 185, 129, 0.14)',
              color: 'var(--accent-primary)',
            }}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            {t.wechatTipBtn}
          </button>

          <div className="flex items-center gap-1 text-[11px] font-bold">
            {(
              [
                ['auto', lang === 'zh' ? '自動' : 'Auto'],
                ['yue', '粵語'],
                ['cmn', '普通話'],
                ['en', 'EN'],
              ] as Array<[LanguageHint, string]>
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setLanguageHint(code)}
                className="px-2 py-0.5 rounded-full border cursor-pointer"
                style={{
                  backgroundColor:
                    languageHint === code ? 'var(--accent-warn)' : 'var(--bg-card-subtle)',
                  color:
                    languageHint === code ? 'var(--accent-warn-text)' : 'var(--text-muted)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {voiceError && (
          <p className="text-xs font-bold" style={{ color: 'var(--accent-danger)' }}>
            {voiceError}
          </p>
        )}

        {/* Input Row */}
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => {
              if (recording) stopRecording(true);
              setInputMode(inputMode === 'keyboard' ? 'voice' : 'keyboard');
              setVoiceError('');
            }}
            className="hk-btn w-11 h-11 shrink-0 flex items-center justify-center"
            style={{
              backgroundColor:
                inputMode === 'voice' ? 'var(--accent-warn)' : 'var(--bg-card-subtle)',
              color: inputMode === 'voice' ? 'var(--accent-warn-text)' : 'var(--text-main)',
            }}
            title={inputMode === 'keyboard' ? '切換語音模式' : '切換鍵盤模式'}
          >
            {inputMode === 'keyboard' ? <Mic className="w-5 h-5" /> : <Keyboard className="w-5 h-5" />}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleImagePicked(e)}
          />
          <button
            type="button"
            disabled={processing || recording}
            onClick={() => fileInputRef.current?.click()}
            className="hk-btn w-11 h-11 shrink-0 flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
            title={lang === 'zh' ? '上傳付款截圖自動記賬' : 'Scan Payment Screenshot'}
          >
            <Camera className="w-5 h-5" />
          </button>

          {inputMode === 'keyboard' ? (
            <>
              <textarea
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onCompositionStart={() => setIsComposing(true)}
                onCompositionEnd={() => setIsComposing(false)}
                onKeyDown={handleKeyDown}
                placeholder={t.chatPlaceholder}
                className="hk-input flex-1 px-3 py-2.5 text-sm font-medium resize-none max-h-28"
              />
              <button
                type="button"
                disabled={processing || !draft.trim()}
                onClick={() => void handleSendText()}
                className="hk-btn px-4 h-11 shrink-0 flex items-center gap-1.5 text-sm font-black"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-primary-text)',
                }}
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{t.send}</span>
              </button>
            </>
          ) : !recording ? (
            <button
              type="button"
              disabled={processing}
              onClick={() => void startRecording()}
              className="hk-btn flex-1 h-11 flex items-center justify-center gap-2 text-sm font-black"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              <Mic className="w-4 h-4" />
              {t.voiceStart}
            </button>
          ) : (
            <div className="flex-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="hk-btn flex-1 h-11 flex items-center justify-center gap-2 text-sm font-black"
                style={{ backgroundColor: 'var(--accent-danger)', color: '#FFFFFF' }}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>
                  {t.voiceStop} ({recordSeconds}s)
                </span>
                <span className="inline-flex items-end gap-0.5 h-4 ml-1">
                  <span className="w-1 h-full bg-white rounded-full animate-voice-wave" />
                  <span
                    className="w-1 h-full bg-white rounded-full animate-voice-wave"
                    style={{ animationDelay: '0.15s' }}
                  />
                  <span
                    className="w-1 h-full bg-white rounded-full animate-voice-wave"
                    style={{ animationDelay: '0.3s' }}
                  />
                </span>
              </button>
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="hk-btn px-3 h-11 text-xs font-bold"
                style={{ backgroundColor: 'var(--bg-card-subtle)', color: 'var(--text-main)' }}
              >
                {t.voiceCancel}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* WeChat Input (微信輸入法 / WeType) Tip Modal */}
      {showWechatTip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setShowWechatTip(false)}
        >
          <div
            className="hk-card-lg max-w-md w-full p-5 space-y-3 animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">
                {lang === 'zh'
                  ? '點樣配合「微信輸入法」極速粵語記賬？'
                  : 'Using WeChat Input (WeType) Voice Dictation'}
              </h3>
              <button
                type="button"
                onClick={() => setShowWechatTip(false)}
                className="p-1 rounded-lg cursor-pointer"
                style={{ backgroundColor: 'var(--bg-card-subtle)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              <p>
                {lang === 'zh'
                  ? '微信輸入法未有開放免費網頁 API，但小白記賬特設「雙語音模式」，讓你同時享有兩個最強選擇：'
                  : 'Tencent does not expose a free public website API for WeChat Input, so XiaoBai gives you two seamless voice paths:'}
              </p>
              <div className="hk-subtle p-3 space-y-1">
                <p className="font-black" style={{ color: 'var(--text-main)' }}>
                  1. {lang === 'zh' ? '原生微信輸入法 (零配額、100% 騰訊粵語準確度)' : 'Native WeChat Keyboard (Unlimited, 100% Tencent Accuracy)'}
                </p>
                <p>
                  {lang === 'zh'
                    ? '在 iPhone / Android / Mac / Windows 安裝免費「微信輸入法 (WeType)」，點擊本頁輸入框後，直接按鍵盤上的咪高峰圖示講廣東話／普通話／中英夾雜，轉完文字按發送即可自動分類！'
                    : 'Install the free WeChat Input (WeType) keyboard on iOS/Android/Windows/Mac, tap the chat input box here, hit the keyboard mic for ultra-accurate Cantonese/Mandarin/English dictation, then tap Send!'}
                </p>
              </div>
              <div className="hk-subtle p-3 space-y-1">
                <p className="font-black" style={{ color: 'var(--text-main)' }}>
                  2. {lang === 'zh' ? '內置免費 AI 咪高峰 (Groq Whisper v3 + Gemini)' : 'Built-In Free AI Mic (Groq Whisper v3 + Gemini)'}
                </p>
                <p>
                  {lang === 'zh'
                    ? '未裝微信輸入法時，直接按左下角 🎙️ 掣錄音，免費雲端 AI 會自動識別粵語／普通話／英文並一次過拆分成多筆賬目！'
                    : 'When WeChat Input is not installed, tap the bottom-left 🎙️ button to record directly — our free Groq Whisper v3 & Gemini Flash pipeline transcribes and splits expenses automatically.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowWechatTip(false)}
              className="hk-btn w-full py-2 text-sm font-black"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              {lang === 'zh' ? '明白，立即開始記賬！' : 'Got it!'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
