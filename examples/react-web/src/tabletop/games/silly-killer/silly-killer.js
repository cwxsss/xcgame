import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import { drawSignals } from './signals';

export const MISS_LIMIT = 3;
const CHOICE_COUNT = 3;
// Leave at least three eligible voters once the killer steps aside.
const hitGoal = (size) => Math.min(3, size - 4);

// Everyone sends the same ready action, including non-applicants.
function readyUp({ G, playerID }, roles = []) {
  if (
    !G.seats.includes(playerID) ||
    G.ready[playerID] ||
    !Array.isArray(roles) ||
    roles.length > 2 ||
    !roles.every((role) => role === 'boss' || role === 'killer') ||
    new Set(roles).size !== roles.length
  )
    return INVALID_MOVE;
  (G.applications ??= {})[playerID] = roles;
  G.ready[playerID] = true;
}

function unready({ G, playerID }) {
  if (!G.seats.includes(playerID) || !G.ready[playerID]) return INVALID_MOVE;
  delete G.applications?.[playerID];
  G.ready[playerID] = false;
}

function drawOptions({ seats, applications = {} }) {
  // Keep all pairs satisfying the most requests. A lone dual applicant
  // gets either role with equal probability and a random partner.
  const byMatches = [[], [], []];
  for (const boss of seats) {
    for (const killer of seats) {
      if (boss === killer) continue;
      const matches =
        (applications[boss]?.includes('boss') ? 1 : 0) +
        (applications[killer]?.includes('killer') ? 1 : 0);
      byMatches[matches].push([boss, killer]);
    }
  }
  return byMatches.findLast((pairs) => pairs.length > 0);
}

function deal({ G, playerID, random, events }) {
  if (playerID !== '0' || !G.ready.every(Boolean)) return INVALID_MOVE;
  const pairs = drawOptions(G);
  const [boss, killer] = pairs[random.Die(pairs.length) - 1];
  const targets = random.Shuffle(
    G.seats.filter((id) => id !== boss && id !== killer),
  );
  delete G.applications;
  const cues = drawSignals(random, CHOICE_COUNT + targets.length);
  G.secret = {
    boss,
    killer,
    choices: cues.slice(0, CHOICE_COUNT),
    signal: null,
    targets,
    decoys: Object.fromEntries(
      targets.map((id, i) => [id, cues[CHOICE_COUNT + i]]),
    ),
    votes: {},
  };
  G.started = true;
  events.endPhase();
}

function chooseSignal({ G, playerID }, index) {
  const { boss, signal, choices } = G.secret;
  if (
    playerID !== boss ||
    signal ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= choices.length
  )
    return INVALID_MOVE;
  G.secret.signal = choices[index];
  delete G.secret.choices;
}

// A real boss cannot point at a bot in the room. Only acknowledge the
// current shot, so a delayed tap cannot send the next target as well.
function cueKiller({ G, playerID }, shot) {
  const { boss, killer, signal, cueSent } = G.secret;
  if (
    playerID !== boss ||
    !G.bots?.includes(killer) ||
    !signal ||
    cueSent ||
    shot !== G.shots.length ||
    G.voters.length ||
    G.result
  )
    return INVALID_MOVE;
  G.secret.cueSent = true;
}

function finish(G, goodWon, reason) {
  const { boss, killer } = G.secret;
  G.result = {
    reason,
    goodWon,
    winners: goodWon ? G.secret.targets : [boss, killer],
  };
}

function callTarget({ G, playerID }, id) {
  const { killer, targets } = G.secret;
  if (
    !G.secret.signal ||
    G.voters.length ||
    playerID !== killer ||
    !G.seats.includes(id) ||
    id === killer ||
    G.out.includes(id)
  )
    return INVALID_MOVE;

  // The killer points at a player and confirms the seat on their phone.
  const hit = id === targets[G.out.length];
  delete G.secret.cueSent;
  G.shots.push({ id, hit });
  if (hit) G.out.push(id);
  if (G.shots.length - G.out.length >= MISS_LIMIT) {
    finish(G, true, '杀手累计失手三次');
  } else if (G.out.length === G.goal) {
    G.voters = G.seats.filter((p) => p !== killer && !G.out.includes(p));
    G.candidates = G.voters;
  }
}

function vote({ G, playerID }, id, round) {
  const { votes, boss } = G.secret;
  // Concurrent votes may arrive with an old state ID, but never cross a runoff.
  if (
    round !== G.tallies.length ||
    !G.voters.includes(playerID) ||
    !G.candidates.includes(id) ||
    id === playerID ||
    Object.hasOwn(votes, playerID)
  )
    return INVALID_MOVE;
  votes[playerID] = id;
  if (Object.keys(votes).length !== G.voters.length) return;

  const totals = Object.fromEntries(G.candidates.map((p) => [p, 0]));
  for (const choice of Object.values(votes)) totals[choice]++;
  G.tallies.push(totals);
  G.secret.votes = {};
  const max = Math.max(...Object.values(totals));
  const leaders = G.candidates.filter((p) => totals[p] === max);
  if (leaders.length === 1) {
    const found = leaders[0] === boss;
    finish(
      G,
      found,
      `${Number(leaders[0]) + 1} 号以 ${max} 票被指认，${found ? '抓到了老板' : '老板成功脱身'}`,
    );
  } else if (G.tallies.length === 1) {
    G.candidates = leaders;
  } else {
    finish(G, false, '加投仍然平票，老板成功脱身');
  }
}

function privateCard(G, id) {
  const { boss, killer, targets, signal, decoys } = G.secret;
  if (id === boss) {
    if (!signal) return { role: '老板', choices: G.secret.choices };
    return {
      role: '老板',
      signal,
      target: G.voters.length ? null : targets[G.out.length],
      ...(!G.voters.length && G.bots?.includes(killer)
        ? { aiPartner: true, cueSent: Boolean(G.secret.cueSent) }
        : {}),
    };
  }
  if (id === killer) {
    const card = { role: '杀手', signal };
    if (signal && !G.voters.length && G.bots?.includes(boss)) {
      card.aiPartner = true;
      card.target = targets[G.out.length];
    }
    return card;
  }
  return { role: '好人', signal: decoys[id] };
}

export const SillyKiller = {
  name: 'silly-killer',
  minPlayers: 5,
  maxPlayers: 10,
  disableUndo: true,
  // Redacting arguments still exposes the actor. The table uses shots and
  // tallies for its public history, never the engine's per-seat action log.
  disableLog: true,
  setup({ ctx }) {
    return {
      started: false,
      applications: {},
      seats: Array.from({ length: ctx.numPlayers }, (_, i) => String(i)),
      ready: Array(ctx.numPlayers).fill(false),
      goal: hitGoal(ctx.numPlayers),
      shots: [],
      out: [],
      voters: [],
      candidates: [],
      tallies: [],
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        readyUp: {
          client: false,
          ignoreStaleStateID: true,
          move: readyUp,
        },
        unready: { client: false, ignoreStaleStateID: true, move: unready },
        // The server sends the old and new seats when someone moves or leaves.
        syncSeats: {
          client: false,
          move({ G, playerID }, seats) {
            if (playerID !== '0' || !Array.isArray(seats)) return INVALID_MOVE;
            for (const id of seats) {
              if (G.ready[id]) unready({ G, playerID: id });
            }
          },
        },
        startGame: { client: false, move: deal },
      },
    },
    play: {
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        // Keep the boss out of public per-seat move counters as well.
        chooseSignal: { client: false, noLimit: true, move: chooseSignal },
        cueKiller: { client: false, noLimit: true, move: cueKiller },
        callTarget: { client: false, move: callTarget },
        vote: {
          client: false,
          ignoreStaleStateID: true,
          move: vote,
        },
      },
    },
  },
  endIf: ({ G }) => G.result,
  playerView({ G, playerID }) {
    const { secret, applications, ...view } = G;
    if (!secret) {
      view.myApplications = applications?.[playerID] ?? [];
      return view;
    }
    if (G.result) {
      view.reveal = Object.fromEntries(
        G.seats.map((id) => [id, privateCard(G, id).role]),
      );
      view.signal = secret.signal;
    } else if (G.seats.includes(playerID)) {
      view.card = privateCard(G, playerID);
      view.hasVoted = Object.hasOwn(secret.votes, playerID);
    }
    view.killer = G.shots.length ? secret.killer : null;
    view.voteCount = Object.keys(secret.votes).length;
    return view;
  },
};
