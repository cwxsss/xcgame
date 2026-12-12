import React, { useRef, useState } from 'react';
import { boardProofPayload, proofPayload } from './card-proof';

function hexDigest(bytes) {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function verify(entry, board, game, playerID) {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle || typeof TextEncoder === 'undefined')
    return { state: 'unsupported' };
  if (!entry?.salt || !Array.isArray(entry.hand)) return { state: 'hidden' };
  const payload = proofPayload(entry, game, playerID);
  const bytes = new TextEncoder().encode(JSON.stringify([entry.salt, payload]));
  const digest = await cryptoApi.subtle.digest('SHA-256', bytes);
  const state =
    hexDigest(digest) === String(entry.digest).toLowerCase()
      ? 'valid'
      : 'invalid';
  if (state === 'invalid' || !board?.salt || !Array.isArray(board.cards))
    return { state };
  const boardBytes = new TextEncoder().encode(
    JSON.stringify([board.salt, boardProofPayload(board, game)]),
  );
  const boardDigest = await cryptoApi.subtle.digest('SHA-256', boardBytes);
  return {
    state,
    boardState:
      hexDigest(boardDigest) === String(board.digest).toLowerCase()
        ? 'valid'
        : 'invalid',
  };
}

// CardTable is keyed by round. Keep the first observed hashes for that round,
// even if the server later sends a different proof ID or replaces a digest.
export function DealProof({ G, game, playerID }) {
  const proof = G.dealProof;
  const observed = useRef(proof);
  const [status, setStatus] = useState(null);
  if (!proof || !observed.current) return null;
  const baseline = observed.current;
  const visible = Object.entries(proof.entries).filter(
    ([, entry]) => entry.salt,
  );
  const version = JSON.stringify([
    proof,
    G.community,
    G.players?.map((p) => p.cards ?? p.hand),
  ]);
  async function check() {
    const report = (message) => setStatus({ version, message });
    try {
      if (!globalThis.crypto?.subtle) return report('当前浏览器不支持核验');
      if (
        baseline.id !== proof.id ||
        baseline.board?.digest !== proof.board?.digest ||
        Object.keys(baseline.entries).some(
          (id) => baseline.entries[id].digest !== proof.entries[id]?.digest,
        )
      )
        return report('警告：发牌摘要已改变');
      if (!visible.length) return report('等待亮牌后核验');
      for (const [id, entry] of visible) {
        const p = G.players?.[id];
        const current = G.hands?.[id] ?? p?.hand ?? p?.cards;
        let actual = current.map((c) => c?.id ?? c);
        if (game === 'paodekuai') {
          const gone = G.played
            .filter((t) => t.playerID === id)
            .flatMap((t) => t.cards.map((c) => c.id));
          actual = actual.concat(gone).sort((a, b) => a - b);
        }
        const expected =
          game === 'paodekuai'
            ? [...entry.hand].sort((a, b) => a - b)
            : entry.hand;
        if (
          game !== 'colorcards' &&
          JSON.stringify(actual) !== JSON.stringify(expected)
        )
          return report('手牌与发牌记录不一致');
        if (
          game === 'colorcards' &&
          observed.current.entries[id].hand &&
          JSON.stringify(observed.current.entries[id].hand) !==
            JSON.stringify(entry.hand)
        )
          return report('起手记录已改变');
        const result = await verify(entry, proof.board, game, id);
        if (result.state !== 'valid' || result.boardState === 'invalid')
          return report('发牌核验失败');
      }
      if (
        proof.board?.salt &&
        JSON.stringify(proof.board.cards) !==
          JSON.stringify(G.community.map((c) => c.id))
      )
        return report('公共牌核验失败');
      report(
        '✓ ' +
          visible.length +
          ' 份起手记录' +
          (proof.board?.salt ? '及公共牌' : '') +
          '与摘要匹配',
      );
    } catch {
      report('核验失败，请检查本局记录');
    }
  }
  return (
    <section className="deal-proof">
      <button type="button" onClick={check}>
        核验发牌承诺
      </button>
      <p role="status">
        {status?.version === version
          ? status.message
          : '仅核验已可见的起手记录，德州五张公共牌翻齐后可一起核验。'}
      </p>
      <small>
        对比本次进入牌局时收到的摘要，不能证明洗牌随机性。
        {proof.entries[playerID]?.digest.slice(0, 12)}
      </small>
    </section>
  );
}
