import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AdminPanel } from './AdminPanel';
import { BrandLogo } from './BrandLogo';
import './entry.css';

const ACCESS_ENDPOINT = '/access';

export const EntryAccessContext = React.createContext(null);

function readSafeNext() {
  const next = new URLSearchParams(window.location.search).get('next');
  if (!next || !next.startsWith('/avalon/')) return null;
  try {
    const target = new URL(next, window.location.origin);
    if (
      target.origin !== window.location.origin ||
      !target.pathname.startsWith('/avalon/')
    ) {
      return null;
    }
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}

function getRetryAfter(response) {
  const value = Number.parseInt(response.headers.get('Retry-After') || '', 10);
  return Number.isFinite(value) && value > 0 ? value : 30;
}

async function readResponse(response) {
  try {
    const result = await response.json();
    if (result.allowed && response.headers.get('x-xcgame-avalon-path') === '/avalon/') {
      return { ...result, avalonPath: '/avalon/' };
    }
    return result;
  } catch {
    return {};
  }
}

export function EntryGate({ children }) {
  const [status, setStatus] = useState('checking');
  const [accessInfo, setAccessInfo] = useState(null);
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => window.location.hash === '#/admin',
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const passwordInputRef = useRef(null);

  useEffect(() => {
    const onHash = () => setIsAdminRoute(window.location.hash === '#/admin');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const checkAccess = useCallback(async (signal) => {
    setStatus('checking');
    setError('');

    try {
      const response = await fetch(ACCESS_ENDPOINT, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal,
      });
      const result = await readResponse(response);

      if (!response.ok) {
        throw new Error(result.message || 'access-check-failed');
      }

      setStatus(result.allowed ? 'allowed' : 'locked');
      setAccessInfo(result.allowed ? result : null);
      if (result.allowed) {
        setPassword('');
      }
    } catch (requestError) {
      if (requestError.name === 'AbortError') {
        return;
      }
      setStatus('error');
      setError('暂时无法连接游戏厅，请检查网络后重试。');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    checkAccess(controller.signal);
    return () => controller.abort();
  }, [checkAccess]);

  useEffect(() => {
    if (retryAfter <= 0) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setRetryAfter((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [retryAfter]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || retryAfter > 0 || !password) {
      return;
    }

    if (mode === 'register') {
      if (!username.trim()) {
        setError('请输入用户名。');
        return;
      }
      if (password.length < 6) {
        setError('密码至少需要 6 位。');
        return;
      }
      if (password !== confirmPassword) {
        setError('两次输入的密码不一致。');
        return;
      }
      if (!inviteCode.trim()) {
        setError('请输入邀请码。');
        return;
      }
    }

    setSubmitting(true);
    setError('');

    try {
      const endpoint = mode === 'register' ? '/access/register' : ACCESS_ENDPOINT;
      const payload =
        mode === 'register'
          ? { username: username.trim(), password, inviteCode: inviteCode.trim() }
          : { ...(username.trim() ? { username: username.trim() } : {}), password };

      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const result = await readResponse(response);

      if (response.ok && result.allowed) {
        setPassword('');
        setConfirmPassword('');
        setInviteCode('');
        setAccessInfo(result);
        setStatus('allowed');
        return;
      }

      if (response.status === 429) {
        const seconds = getRetryAfter(response);
        setRetryAfter(seconds);
        setError(`尝试次数过多，请在 ${seconds} 秒后再试。`);
      } else if (result.message) {
        setError(result.message);
      } else if (response.status === 401) {
        setPassword('');
        setError(username.trim() ? '账号或密码不正确，请重试。' : '密码不正确，请重试。');
        window.setTimeout(() => passwordInputRef.current?.focus(), 0);
      } else {
        setError('验证暂时不可用，请稍后重试。');
      }
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError('暂时无法连接游戏厅，请检查网络后重试。');
      }
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (status !== 'allowed') return;
    const next = readSafeNext();
    if (next) window.location.replace(next);
  }, [status]);

  if (isAdminRoute) {
    return (
      <AdminPanel
        onBack={() => {
          window.location.hash = '';
          setIsAdminRoute(false);
          checkAccess();
        }}
      />
    );
  }

  if (status === 'allowed') {
    return (
      <EntryAccessContext.Provider value={accessInfo}>
        {children}
      </EntryAccessContext.Provider>
    );
  }

  if (status === 'checking') {
    return (
      <main className="entry-gate" aria-busy="true" aria-live="polite">
        <section className="entry-gate__card entry-gate__card--checking">
          <div className="entry-gate__mark" aria-hidden="true">
            <BrandLogo size={44} />
          </div>
          <p className="entry-gate__eyebrow">小褚游戏厅</p>
          <h1>正在打开游戏厅</h1>
          <p className="entry-gate__hint">正在检查访问权限，请稍候。</p>
        </section>
      </main>
    );
  }

  if (status === 'error') {
    return (
      <main className="entry-gate">
        <section className="entry-gate__card" role="alert">
          <div className="entry-gate__mark" aria-hidden="true">
            <BrandLogo size={44} />
          </div>
          <p className="entry-gate__eyebrow">小褚游戏厅</p>
          <h1>暂时无法打开游戏厅</h1>
          <p className="entry-gate__hint">{error}</p>
          <button
            className="entry-gate__button"
            type="button"
            onClick={() => checkAccess()}
          >
            重新检查
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="entry-gate">
      <section className="entry-gate__card">
        <div className="entry-gate__mark" aria-hidden="true">
          <BrandLogo size={44} />
        </div>
        <p className="entry-gate__eyebrow">小褚游戏厅</p>
        <h1>{mode === 'register' ? '注册账号' : '进入游戏厅'}</h1>
        <div className="entry-gate__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'is-active' : ''}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            登录进入
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'is-active' : ''}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            邀请码注册
          </button>
        </div>
        <p className="entry-gate__hint">
          {mode === 'register'
            ? '需凭管理员发放的邀请码注册，注册成功后自动进入游戏厅。'
            : '可使用注册账号密码登录，或直接输入游戏厅访问密码。'}
        </p>
        <form className="entry-gate__form" onSubmit={handleSubmit}>
          <label htmlFor="entry-gate-username">
            {mode === 'register' ? '用户名' : '账号（使用全局密码可留空）'}
          </label>
          <input
            id="entry-gate-username"
            name="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              if (error) setError('');
            }}
            placeholder={mode === 'register' ? '2–20位中英文/数字/下划线' : '注册用户名（选填）'}
            disabled={submitting || retryAfter > 0}
          />
          <label htmlFor="entry-gate-password">
            {mode === 'register' ? '设置密码（至少 6 位）' : '密码'}
          </label>
          <input
            ref={passwordInputRef}
            id="entry-gate-password"
            name="password"
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (error) {
                setError('');
              }
            }}
            placeholder={mode === 'register' ? '请设置登录密码' : '请输入密码'}
            aria-describedby={error ? 'entry-gate-message' : undefined}
            disabled={submitting || retryAfter > 0}
          />
          {mode === 'register' && (
            <>
              <label htmlFor="entry-gate-confirm">确认密码</label>
              <input
                id="entry-gate-confirm"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (error) setError('');
                }}
                placeholder="再次输入密码"
                disabled={submitting || retryAfter > 0}
              />
              <label htmlFor="entry-gate-invite">邀请码</label>
              <input
                id="entry-gate-invite"
                name="inviteCode"
                type="text"
                value={inviteCode}
                onChange={(event) => {
                  setInviteCode(event.target.value.toUpperCase());
                  if (error) setError('');
                }}
                placeholder="例如：XC-8F3A-9K2M"
                disabled={submitting || retryAfter > 0}
              />
            </>
          )}
          <button
            className="entry-gate__button"
            type="submit"
            disabled={submitting || retryAfter > 0 || !password}
          >
            {submitting
              ? '处理中…'
              : retryAfter > 0
                ? `请等待 ${retryAfter} 秒`
                : mode === 'register'
                  ? '注册并进入'
                  : '进入游戏厅'}
          </button>
        </form>
        {error && (
          <p id="entry-gate-message" className="entry-gate__error" role="alert">
            {error}
          </p>
        )}
        <div className="entry-gate__footer">
          <button
            type="button"
            className="entry-gate__link"
            onClick={() => {
              window.location.hash = '#/admin';
              setIsAdminRoute(true);
            }}
          >
            ⚙ 管理后台
          </button>
        </div>
      </section>
    </main>
  );
}
