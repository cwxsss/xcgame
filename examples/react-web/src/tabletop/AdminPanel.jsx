import React, { useCallback, useEffect, useState } from 'react';

function formatTime(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AdminPanel({ onBack }) {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [invites, setInvites] = useState([]);
  const [users, setUsers] = useState([]);
  const [gameCatalog, setGameCatalog] = useState([]);
  const [defaultAllowedGames, setDefaultAllowedGames] = useState(null);
  const [editingPermTarget, setEditingPermTarget] = useState(null); // null | '__default__' | username
  const [permSelection, setPermSelection] = useState(null); // null (全部) | string[]
  const [savingPerm, setSavingPerm] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [opMessage, setOpMessage] = useState('');

  const [genCount, setGenCount] = useState(1);
  const [genMaxUses, setGenMaxUses] = useState(1);
  const [genNote, setGenNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [lastCreated, setLastCreated] = useState([]);

  const fetchOverview = useCallback(async () => {
    setLoadingData(true);
    try {
      const res = await fetch('/admin/overview', { credentials: 'same-origin' });
      if (res.status === 401) {
        setAuthed(false);
        return;
      }
      const data = await res.json();
      setInvites(Array.isArray(data.invites) ? data.invites : []);
      setUsers(Array.isArray(data.users) ? data.users : []);
      setGameCatalog(Array.isArray(data.gameCatalog) ? data.gameCatalog : []);
      setDefaultAllowedGames(
        Array.isArray(data.defaultAllowedGames) ? data.defaultAllowedGames : null,
      );
    } catch {
      setOpMessage('加载后台数据失败，请刷新重试。');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/admin/session', { credentials: 'same-origin' });
        const data = await res.json();
        if (!active) return;
        if (data.authenticated) {
          setAuthed(true);
          setAdminName(data.username || 'chuais');
          await fetchOverview();
        }
      } catch {
        // 忽略会话检查异常
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchOverview]);

  async function handleLogin(e) {
    e.preventDefault();
    if (loggingIn || !username.trim() || !password) return;
    setLoggingIn(true);
    setAuthError('');
    try {
      const res = await fetch('/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (res.ok && data.authenticated) {
        setAuthed(true);
        setAdminName(data.username || username.trim());
        setPassword('');
        await fetchOverview();
      } else {
        setAuthError(data.message || '管理员账号或密码错误。');
      }
    } catch {
      setAuthError('连接服务器失败，请稍后重试。');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch('/admin/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    setAuthed(false);
    setInvites([]);
    setUsers([]);
    setLastCreated([]);
  }

  async function handleGenerate(e) {
    e.preventDefault();
    if (generating) return;
    setGenerating(true);
    setOpMessage('');
    try {
      const res = await fetch('/admin/invites', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count: Number(genCount),
          maxUses: Number(genMaxUses),
          note: genNote.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.created)) {
        setLastCreated(data.created);
        setGenNote('');
        setOpMessage(`已生成 ${data.created.length} 个邀请码`);
        await fetchOverview();
      } else {
        setOpMessage(data.message || '生成失败');
      }
    } catch {
      setOpMessage('生成邀请码请求失败');
    } finally {
      setGenerating(false);
    }
  }

  async function handleRevokeInvite(code) {
    const res = await fetch('/admin/invites/revoke', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (res.ok) await fetchOverview();
  }

  async function handleToggleUser(targetUser) {
    const res = await fetch('/admin/users/toggle', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: targetUser }),
    });
    if (res.ok) await fetchOverview();
  }

  function openPermEditor(target, currentGames) {
    setEditingPermTarget(target);
    setPermSelection(Array.isArray(currentGames) ? [...currentGames] : null);
  }

  function togglePermGame(gameId) {
    setPermSelection((prev) => {
      const base = Array.isArray(prev) ? prev : gameCatalog.map((g) => g.id);
      const next = base.includes(gameId)
        ? base.filter((id) => id !== gameId)
        : [...base, gameId];
      return next;
    });
  }

  async function savePermissions() {
    if (!editingPermTarget || savingPerm) return;
    setSavingPerm(true);
    setOpMessage('');
    try {
      const res = await fetch('/admin/users/games', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: editingPermTarget,
          allowedGames: permSelection,
        }),
      });
      if (res.ok) {
        setOpMessage(
          editingPermTarget === '__default__'
            ? '已更新默认新用户游戏权限'
            : `已更新用户 ${editingPermTarget} 的可见游戏权限`,
        );
        setEditingPermTarget(null);
        await fetchOverview();
      } else {
        setOpMessage('保存游戏权限失败');
      }
    } catch {
      setOpMessage('保存游戏权限请求失败');
    } finally {
      setSavingPerm(false);
    }
  }

  function formatAllowedSummary(allowed) {
    if (!Array.isArray(allowed)) return '全部游戏';
    if (allowed.length === 0) return '已禁止全部';
    const titleMap = new Map(gameCatalog.map((g) => [g.id, g.title]));
    const names = allowed.slice(0, 2).map((id) => titleMap.get(id) || id);
    return allowed.length > 2
      ? `${names.join('、')} 等 ${allowed.length} 款`
      : `${names.join('、')} (${allowed.length})`;
  }

  function copyText(text, label = '已复制') {
    navigator.clipboard?.writeText(text).then(
      () => setOpMessage(`${label}：${text}`),
      () => setOpMessage('浏览器未授权剪贴板，请手动复制'),
    );
  }

  if (checking) {
    return (
      <main className="entry-gate">
        <section className="entry-gate__card entry-gate__card--checking">
          <div className="entry-gate__mark" aria-hidden="true">⚙</div>
          <p className="entry-gate__eyebrow">小褚游戏厅</p>
          <h1>正在进入管理后台…</h1>
        </section>
      </main>
    );
  }

  if (!authed) {
    return (
      <main className="entry-gate">
        <section className="entry-gate__card">
          <div className="entry-gate__mark" aria-hidden="true">⚙</div>
          <p className="entry-gate__eyebrow">小褚游戏厅 · 管理后台</p>
          <h1>管理员登录</h1>
          <form className="entry-gate__form" onSubmit={handleLogin}>
            <label htmlFor="admin-username">管理员账号</label>
            <input
              id="admin-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="请输入管理员账号"
            />
            <label htmlFor="admin-password">管理员密码</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入管理员密码"
            />
            <button
              className="entry-gate__button"
              type="submit"
              disabled={loggingIn || !username.trim() || !password}
            >
              {loggingIn ? '登录中…' : '登录管理后台'}
            </button>
          </form>
          {authError && (
            <p className="entry-gate__error" role="alert">
              {authError}
            </p>
          )}
          <div className="entry-gate__footer">
            <button type="button" className="entry-gate__link" onClick={onBack}>
              ← 返回游戏厅入口
            </button>
          </div>
        </section>
      </main>
    );
  }

  const activeInvites = invites.filter(
    (i) => !i.revoked && (i.maxUses === 0 || i.usedCount < i.maxUses),
  ).length;
  const totalActivations = invites.reduce((sum, i) => sum + (i.usedCount || 0), 0);

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="entry-gate__eyebrow">小褚游戏厅 · 管理后台</p>
          <h1>邀请码与用户管理</h1>
        </div>
        <div className="admin-header__actions">
          <span className="admin-badge">管理员：{adminName}</span>
          <button type="button" className="admin-btn" onClick={onBack}>
            返回游戏厅
          </button>
          <button type="button" className="admin-btn is-muted" onClick={handleLogout}>
            退出后台
          </button>
        </div>
      </header>

      <section className="admin-stats">
        <div className="admin-stat-card">
          <span>注册用户</span>
          <strong>{users.length}</strong>
        </div>
        <div className="admin-stat-card">
          <span>可用邀请码</span>
          <strong>{activeInvites}</strong>
        </div>
        <div className="admin-stat-card">
          <span>累计激活次数</span>
          <strong>{totalActivations}</strong>
        </div>
      </section>

      <section className="admin-panel">
        <h2>生成注册邀请码</h2>
        <form className="admin-gen-form" onSubmit={handleGenerate}>
          <label>
            数量
            <select value={genCount} onChange={(e) => setGenCount(Number(e.target.value))}>
              <option value={1}>1 个</option>
              <option value={5}>5 个</option>
              <option value={10}>10 个</option>
              <option value={20}>20 个</option>
            </select>
          </label>
          <label>
            可用次数
            <select value={genMaxUses} onChange={(e) => setGenMaxUses(Number(e.target.value))}>
              <option value={1}>1 次（一次性）</option>
              <option value={5}>5 次</option>
              <option value={10}>10 次</option>
              <option value={0}>不限次数</option>
            </select>
          </label>
          <label className="is-grow">
            备注（可选）
            <input
              type="text"
              value={genNote}
              onChange={(e) => setGenNote(e.target.value)}
              placeholder="例如：微信群好友"
              maxLength={40}
            />
          </label>
          <button type="submit" className="admin-btn is-primary" disabled={generating}>
            {generating ? '生成中…' : '+ 生成邀请码'}
          </button>
        </form>

        {opMessage && <p className="admin-toast">{opMessage}</p>}

        {lastCreated.length > 0 && (
          <div className="admin-created-box">
            <div className="admin-created-head">
              <strong>最新生成的邀请码：</strong>
              <button
                type="button"
                className="admin-mini-btn"
                onClick={() =>
                  copyText(lastCreated.map((c) => c.code).join('\n'), '已复制全部邀请码')
                }
              >
                复制全部
              </button>
            </div>
            <div className="admin-created-codes">
              {lastCreated.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  className="admin-code-pill"
                  onClick={() => copyText(c.code, '已复制邀请码')}
                  title="点击复制"
                >
                  {c.code}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="admin-panel">
        <div className="admin-panel-head">
          <h2>邀请码列表（{invites.length}）</h2>
          <button type="button" className="admin-mini-btn" onClick={fetchOverview} disabled={loadingData}>
            {loadingData ? '刷新中…' : '刷新'}
          </button>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>邀请码</th>
                <th>状态</th>
                <th>使用情况</th>
                <th>备注</th>
                <th>注册用户</th>
                <th>创建时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {invites.length === 0 ? (
                <tr>
                  <td colSpan={7} className="admin-empty">
                    暂无邀请码，请在上方点击生成。
                  </td>
                </tr>
              ) : (
                invites.map((inv) => {
                  const exhausted = inv.maxUses > 0 && inv.usedCount >= inv.maxUses;
                  const statusLabel = inv.revoked ? '已作废' : exhausted ? '已用完' : '可用';
                  const statusClass = inv.revoked
                    ? 'is-revoked'
                    : exhausted
                      ? 'is-used'
                      : 'is-ok';
                  return (
                    <tr key={inv.code}>
                      <td>
                        <code className="admin-code-text">{inv.code}</code>
                      </td>
                      <td>
                        <span className={`admin-status ${statusClass}`}>{statusLabel}</span>
                      </td>
                      <td>
                        {inv.usedCount} / {inv.maxUses === 0 ? '不限' : inv.maxUses}
                      </td>
                      <td>{inv.note || '—'}</td>
                      <td>
                        {inv.usedBy?.length > 0
                          ? inv.usedBy.map((u) => u.username).join('、')
                          : '—'}
                      </td>
                      <td>{formatTime(inv.createdAt)}</td>
                      <td className="admin-ops">
                        <button
                          type="button"
                          className="admin-mini-btn"
                          onClick={() => copyText(inv.code, '已复制邀请码')}
                        >
                          复制
                        </button>
                        <button
                          type="button"
                          className="admin-mini-btn is-danger"
                          onClick={() => handleRevokeInvite(inv.code)}
                        >
                          {inv.revoked ? '恢复' : '作废'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-panel">
        <div className="admin-panel-head">
          <h2>默认新用户可见游戏（当前：{formatAllowedSummary(defaultAllowedGames)}）</h2>
          <button
            type="button"
            className="admin-mini-btn"
            onClick={() => openPermEditor('__default__', defaultAllowedGames)}
          >
            修改默认权限
          </button>
        </div>

        {editingPermTarget && (
          <div className="admin-perm-box">
            <div className="admin-perm-head">
              <strong>
                {editingPermTarget === '__default__'
                  ? '编辑：新注册用户默认可见游戏'
                  : `编辑用户「${editingPermTarget}」可见可玩游戏`}
              </strong>
              <div className="admin-ops">
                <button
                  type="button"
                  className="admin-mini-btn"
                  onClick={() => setPermSelection(null)}
                >
                  全部开放（不限制）
                </button>
                <button
                  type="button"
                  className="admin-mini-btn"
                  onClick={() => setPermSelection([])}
                >
                  全部取消
                </button>
              </div>
            </div>
            <div className="admin-perm-grid">
              {gameCatalog.map((g) => {
                const checked = permSelection === null || permSelection.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className={`admin-perm-chip${checked ? ' is-checked' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermGame(g.id)}
                    />
                    <span>{g.title}</span>
                  </label>
                );
              })}
            </div>
            <div className="admin-perm-actions">
              <button
                type="button"
                className="admin-btn is-muted"
                onClick={() => setEditingPermTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="admin-btn is-primary"
                disabled={savingPerm}
                onClick={savePermissions}
              >
                {savingPerm ? '保存中…' : '保存权限'}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="admin-panel">
        <h2>注册用户列表（{users.length}）</h2>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>用户名</th>
                <th>所用邀请码</th>
                <th>可见可玩游戏</th>
                <th>注册时间</th>
                <th>最近登录</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="admin-empty">
                    暂无通过邀请码注册的用户。
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.username}>
                    <td>
                      <strong>{u.username}</strong>
                    </td>
                    <td>
                      <code className="admin-code-text">{u.inviteCode}</code>
                    </td>
                    <td>{formatAllowedSummary(u.allowedGames)}</td>
                    <td>{formatTime(u.createdAt)}</td>
                    <td>{formatTime(u.lastLoginAt)}</td>
                    <td>
                      <span className={`admin-status ${u.disabled ? 'is-revoked' : 'is-ok'}`}>
                        {u.disabled ? '已停用' : '正常'}
                      </span>
                    </td>
                    <td className="admin-ops">
                      <button
                        type="button"
                        className="admin-mini-btn"
                        onClick={() => openPermEditor(u.username, u.allowedGames)}
                      >
                        游戏权限
                      </button>
                      <button
                        type="button"
                        className="admin-mini-btn is-danger"
                        onClick={() => handleToggleUser(u.username)}
                      >
                        {u.disabled ? '启用' : '停用'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
