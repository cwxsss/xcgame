import { generateNewGame, settings } from '@/core/game/test/const';
import { evilRoles } from '@/core/roles';
import { Game } from '@/core/game';
import { GameRuntime } from '@/core/game/runtime';

const { game, gameHelper } = generateNewGame({}, { merlin: 1, percival: 1, mordred: 1, morgana: 1 });

const servantId = game.players.find((player) => player.role.role === 'servant')!.userID;
const merlinId = game.players.find((player) => player.role.role === 'merlin')!.userID;
const morganaId = game.players.find((player) => player.role.role === 'morgana')!.userID;
const minionId = game.players.find((player) => player.role.role === 'minion')!.userID;
const mordredId = game.players.find((player) => player.role.role === 'mordred')!.userID;
const percivalId = game.players.find((player) => player.role.role === 'percival')!.userID;

describe('Roles', () => {
  test('a second fixed seat can use the card displaced by the first assignment', () => {
    const runtime = new GameRuntime();
    runtime.shuffle = (values) => [...values];
    const table = new Game(
      ['a', 'b', 'c', 'd', 'bot'],
      { roles: { merlin: 1, percival: 1, assassin: 1, morgana: 1 }, addons: {}, features: {} },
      { gameStateChanged: () => undefined },
      undefined,
      [
        { userID: 'bot', role: 'morgana' },
        { userID: 'a', role: 'servant' },
      ],
      false,
      runtime,
    );
    expect(table.players.map((player) => player.role.role)).toEqual([
      'servant',
      'percival',
      'assassin',
      'merlin',
      'morgana',
    ]);
    table.timer.cleanup();
  });

  test('the assassin is recognized like a minion, without revealing the assassin role', () => {
    for (const [name, Role] of Object.entries(evilRoles)) {
      const { visibility } = new Role(game);
      const hidden = ['oberon', 'wraith', 'evilLancelot'].includes(name);
      expect(visibility.assassin).toBe(hidden ? undefined : 'evil');
    }
  });

  test('Game have valid amount of player in both teams', () => {
    const loyalty = game.players.reduce(
      (acc, el) => {
        acc[el.role.loyalty] += 1;
        return acc;
      },
      { evil: 0, good: 0 },
    );

    expect(loyalty).toEqual(settings.players);
  });

  test('All visibility is empty', () => {
    expect(game.visibleRolesState['all']).toBe(undefined);
  });

  test('Servant dont see anyone', () => {
    expect(game.visibleRolesState[servantId]).toStrictEqual({ [servantId]: 'servant' });
  });

  test('Merlin see morgana and minion and dont know their roles', () => {
    expect(game.visibleRolesState[merlinId]).toStrictEqual({
      [morganaId]: 'evil',
      [merlinId]: 'merlin',
      [minionId]: 'evil',
    });
  });

  test('Percival see morgana and merlin but dont know their roles', () => {
    expect(game.visibleRolesState[percivalId]).toStrictEqual({
      [percivalId]: 'percival',
      [merlinId]: 'mysteryWizard',
      [morganaId]: 'mysteryWizard',
    });
  });

  test('Minion see his teammates', () => {
    expect(game.visibleRolesState[minionId]).toStrictEqual({
      [minionId]: 'minion',
      [morganaId]: 'evil',
      [mordredId]: 'evil',
    });
  });

  test('Should reveal all roles in end of game', () => {
    for (let i = 0; i < 3; i += 1) {
      gameHelper.selectPlayersOnMission(1).sentSelectedPlayers().makeVotes().makeActions(1);
    }

    const roles = game.players.reduce<any>((acc, el) => {
      acc[el.userID] = el.role.role;
      return acc;
    }, {});

    expect(game.visibleRolesState.all).toStrictEqual(roles);
  });
});
