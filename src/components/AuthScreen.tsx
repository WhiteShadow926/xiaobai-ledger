import React, { useState } from 'react';
import { KeyRound, Lock, Mail, ShieldCheck, Sparkles, User } from 'lucide-react';
import { HK_SKINS } from '../data/hkPreset';
import { getSupabaseClient, isCloudConfigured, signUpWithInviteCode } from '../services/ledgerService';
import type { Lang, SkinId } from '../types/ledger';
import { XiaoBaiMascot } from './HkIcons';

interface AuthScreenProps {
  lang: Lang;
  skin: SkinId;
  onChangeLang: (lang: Lang) => void;
  onChangeSkin: (skin: SkinId) => void;
  onEnterSandbox: () => void;
}

export function AuthScreen({
  lang,
  skin,
  onChangeLang,
  onChangeSkin,
  onEnterSandbox,
}: AuthScreenProps) {
  const cloudReady = isCloudConfigured();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!cloudReady) {
      setError(
        lang === 'zh'
          ? '雲端資料庫尚未設定密鑰，請先點擊下方「本地預覽試玩」體驗所有功能！'
          : 'Cloud database keys are not configured yet. Tap "Try Local Preview" below to explore all features!'
      );
      return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    setBusy(true);
    try {
      if (mode === 'login') {
        const { error: signInErr } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw new Error(signInErr.message);
      } else if (mode === 'signup') {
        const res = await signUpWithInviteCode({
          email: email.trim(),
          password,
          displayName: displayName.trim(),
          inviteCode: inviteCode.trim(),
        });
        if (!res.ok) throw new Error(res.error || 'Sign up failed');
        const { error: autoLoginErr } = await client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (autoLoginErr) throw new Error(autoLoginErr.message);
      } else {
        const { error: resetErr } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        if (resetErr) throw new Error(resetErr.message);
        setNotice(
          lang === 'zh'
            ? '重設密碼連結已寄出，請檢查你的電郵信箱。'
            : 'Password reset link sent. Please check your inbox.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <div className="hk-top-strip" />
      <div className="max-w-md w-full mx-auto px-4 py-6 flex-1 flex flex-col justify-center">
        {/* Top quick skin + language bar */}
        <div className="flex items-center justify-between gap-2 mb-5">
          <div className="flex items-center gap-1.5">
            {HK_SKINS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChangeSkin(s.id)}
                className={`px-2.5 py-1 text-xs font-bold rounded-full border transition cursor-pointer ${
                  skin === s.id
                    ? 'scale-105'
                    : 'opacity-70 hover:opacity-100'
                }`}
                style={{
                  backgroundColor: skin === s.id ? 'var(--accent-warn)' : 'var(--bg-card)',
                  color: skin === s.id ? 'var(--accent-warn-text)' : 'var(--text-main)',
                  borderColor: 'var(--border-color)',
                }}
              >
                {lang === 'zh' ? s.labelZh : s.labelEn}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onChangeLang(lang === 'zh' ? 'en' : 'zh')}
            className="hk-btn px-3 py-1 text-xs font-bold"
            style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-main)' }}
          >
            {lang === 'zh' ? 'EN' : '繁'}
          </button>
        </div>

        {/* Main Card */}
        <div className="hk-card-lg p-6 animate-pop-in">
          <div className="flex flex-col items-center text-center mb-5">
            <XiaoBaiMascot className="w-16 h-16 mb-2" />
            <h1 className="text-2xl font-black tracking-tight">
              {lang === 'zh' ? '小白記賬' : 'XiaoBai HK Ledger'}
            </h1>
            <p className="text-xs font-medium mt-1" style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? '港式 AI 對話及語音記賬 · 多用戶私密隔離 · 專業 Excel 導出'
                : 'HK AI Chat & Voice Ledger · Strict Multi-User Privacy · Excel Export'}
            </p>
          </div>

          {/* Mode Tabs */}
          <div
            className="grid grid-cols-2 gap-2 p-1 rounded-xl mb-4"
            style={{ backgroundColor: 'var(--bg-card-subtle)', border: '1.5px solid var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setNotice('');
              }}
              className="py-2 rounded-lg text-sm font-bold transition cursor-pointer"
              style={{
                backgroundColor: mode === 'login' ? 'var(--accent-primary)' : 'transparent',
                color: mode === 'login' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
              }}
            >
              {lang === 'zh' ? '會員登入' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
                setNotice('');
              }}
              className="py-2 rounded-lg text-sm font-bold transition cursor-pointer"
              style={{
                backgroundColor: mode === 'signup' ? 'var(--accent-primary)' : 'transparent',
                color: mode === 'signup' ? 'var(--accent-primary-text)' : 'var(--text-muted)',
              }}
            >
              {lang === 'zh' ? '邀請碼註冊' : 'Invite Sign Up'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold mb-1">
                  {lang === 'zh' ? '暱稱' : 'Display Name'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={lang === 'zh' ? '例如：阿明 / Edi' : 'e.g. Edi'}
                    className="hk-input w-full pl-9 pr-3 py-2.5 text-sm font-medium"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">
                {lang === 'zh' ? '電郵地址' : 'Email'}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="hk-input w-full pl-9 pr-3 py-2.5 text-sm font-medium"
                  required
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-bold mb-1">
                  {lang === 'zh' ? '密碼' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    minLength={6}
                    className="hk-input w-full pl-9 pr-3 py-2.5 text-sm font-medium"
                    required
                  />
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold mb-1">
                  {lang === 'zh' ? '邀請碼 (保護免費 AI 額度)' : 'Invite Code (Protects Free AI Quota)'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder={lang === 'zh' ? '輸入專屬邀請碼' : 'Enter invite code'}
                    className="hk-input w-full pl-9 pr-3 py-2.5 text-sm font-medium"
                    required
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                className="text-xs font-bold p-2.5 rounded-lg"
                style={{ backgroundColor: 'rgba(239,68,68,0.14)', color: 'var(--accent-danger)' }}
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                className="text-xs font-bold p-2.5 rounded-lg"
                style={{ backgroundColor: 'rgba(16,185,129,0.14)', color: 'var(--accent-primary)' }}
              >
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="hk-btn w-full py-2.5 text-sm font-black tracking-wide"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              {busy
                ? lang === 'zh'
                  ? '處理中…'
                  : 'Please wait…'
                : mode === 'login'
                  ? lang === 'zh'
                    ? '立即登入小白記賬'
                    : 'Sign In to XiaoBai'
                  : mode === 'signup'
                    ? lang === 'zh'
                      ? '建立專屬賬戶'
                      : 'Create Private Account'
                    : lang === 'zh'
                      ? '寄送重設密碼電郵'
                      : 'Send Reset Email'}
            </button>
          </form>

          {mode === 'login' && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => setMode('reset')}
                className="text-xs font-bold underline opacity-75 hover:opacity-100 cursor-pointer"
              >
                {lang === 'zh' ? '忘記密碼？' : 'Forgot password?'}
              </button>
            </div>
          )}

          {mode === 'reset' && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-xs font-bold underline opacity-75 hover:opacity-100 cursor-pointer"
              >
                {lang === 'zh' ? '返回登入' : 'Back to Sign In'}
              </button>
            </div>
          )}

          {/* Privacy Guarantee Badge */}
          <div className="hk-subtle p-3 mt-4 flex items-start gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent-primary)' }} />
            <p style={{ color: 'var(--text-muted)' }}>
              {lang === 'zh'
                ? '資料庫啟用 Row-Level Security 嚴格權限隔離，每位用戶只能查閱與導出自己的開支，升級網站永不遺失紀錄。'
                : 'Protected by PostgreSQL Row-Level Security: every account is strictly isolated and survives all future app updates.'}
            </p>
          </div>

          {/* Pre-Setup Local Preview Button (automatically disappears once Cloud Supabase env vars are active) */}
          {!cloudReady && (
            <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={onEnterSandbox}
                className="hk-btn w-full py-2.5 px-3 text-sm font-black flex items-center justify-center gap-2"
                style={{
                  backgroundColor: 'var(--accent-warn)',
                  color: 'var(--accent-warn-text)',
                }}
              >
                <Sparkles className="w-4 h-4" />
                {lang === 'zh'
                  ? '本地預覽試玩 (尚未綁定雲端密鑰)'
                  : 'Try Local Preview (Cloud Keys Pending)'}
              </button>
              <p className="text-[11px] text-center mt-2" style={{ color: 'var(--text-muted)' }}>
                {lang === 'zh'
                  ? '綁定 Supabase + Groq/Gemini 免費密鑰後，此預覽入口會自動隱藏並切換為嚴格多用戶登入。'
                  : 'Once your free Supabase + Groq/Gemini keys are added, this preview button hides and strict cloud login takes over.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
