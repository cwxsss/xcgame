import { roomChannel, userChannel } from '@/helpers/channels';
import { Game } from '@/core/game';
import { GameRuntime } from '@/core/game/runtime';
import { createHash } from 'node:crypto';
import type { TRoomState, TGameMethodsParams, TGetLoyaltyData } from '@/core/game-manager/interface';
import { eventBus } from '@/helpers';
import { Mission } from '@/core/game/history/mission';
import {
  isChargeCard,
  isLeadToVictoryCard,
  isAmbushCard,
  isRestoreHonorCard,
  isKingReturnsCard,
  isWeFoundYouCard,
} from '@/core/game/addons/plot-cards';
import type { TPlotCard } from '@/core/game/addons/plot-cards/interface';

import * as _ from 'lodash';

import {
  Server,
  VisualGameState,
  Player,
  GameOptions,
  TVisibleRole,
  MissionWithResult,
  TLoyalty,
  TRoles,
  TTimerStage,
} from '@avalon/types';

export * from '@/core/game-manager/interface';

type SelectedRole = { userID: string; role: TRoles };
type RecoveryAction = { at: number } & ({ player: string; move: TGameMethodsParams } | { expiredTimer: TTimerStage });

/** Private server checkpoint. Never pass this data through a room socket response. */
export interface GameRecoverySnapshot {
  version: 1;
  seed: string;
  startTime: number;
  players: string[];
  options: GameOptions;
  selectedRoles?: SelectedRole | SelectedRole[];
  actions: RecoveryAction[];
  fingerprint: string;
}

export class GameManager {
  private revision = 0;
  game: Game;
  private ended = false;
  roomState!: TRoomState;
  /** Hook used by a room-local built-in bot runner after every authoritative state change. */
  onStateChanged?: () => void;
  onRecoveryChanged?: () => void;
  private recovery?: Omit<GameRecoverySnapshot, 'fingerprint'>;
  io: Server;
  roomID: string;

  constructor(
    userIDs: string[],
    options: GameOptions,
    io: Server,
    roomID: string,
    selectedRole?: SelectedRole | SelectedRole[],
    useLegacyAiAssassin = false,
    restoring?: GameRecoverySnapshot,
  ) {
    this.roomID = roomID;
    this.io = io;
    const runtime = new GameRuntime(restoring?.seed);
    runtime.replaying = Boolean(restoring);
    const startTime = restoring?.startTime ?? Date.now();
    if (!useLegacyAiAssassin) {
      this.recovery = {
        version: 1,
        seed: runtime.seed,
        startTime,
        players: [...userIDs],
        options: structuredClone(options),
        selectedRoles: structuredClone(selectedRole),
        actions: [],
      };
    }
    this.game = runtime.at(
      startTime,
      () =>
        new Game(
          userIDs,
          options,
          { gameStateChanged: () => this.gameStateChanged() },
          undefined,
          selectedRole,
          useLegacyAiAssassin,
          runtime,
        ),
    );
    this.game.timer.onExpiry = (expiredTimer) => this.recordRecoveryAction({ at: Date.now(), expiredTimer });
    this.game.timer.onAutoPlay = (stage) => this.autoPlayStage(stage);
    this.initRoomState();
  }

  private recordAutoMove(player: string, move: TGameMethodsParams): void {
    this.recordRecoveryAction({ at: Date.now(), player, move });
  }

  private autoPlayStage(stage: TTimerStage): void {
    const auto = new Set(this.game.autoPlayPlayers);
    if (!auto.size || this.game.stage === 'end') return;

    if (stage === 'firstSelectTeam' || stage === 'selectTeam') {
      const leader = this.game.leader;
      if (!auto.has(leader.userID)) return;
      const need = this.game.currentMission.data.settings.players;
      const available = this.game.players.filter((player) => !player.features.isSelected);
      while (this.game.selectedPlayers.length > need) {
        const target = [...this.game.selectedPlayers].pop();
        if (!target) break;
        this.recordAutoMove(leader.userID, { method: 'selectPlayer', playerID: target.userID });
      }
      while (this.game.selectedPlayers.length < need && available.length) {
        const target = available.shift();
        if (!target) break;
        this.recordAutoMove(leader.userID, { method: 'selectPlayer', playerID: target.userID });
      }
      if (this.game.selectedPlayers.length === need) {
        this.recordAutoMove(leader.userID, { method: 'sentSelectedPlayers' });
      }
      return;
    }

    if (stage === 'votingForTeam') {
      for (const player of this.game.vote?.getUnvotedPlayers() ?? []) {
        if (auto.has(player.userID))
          this.recordAutoMove(player.userID, { method: 'voteForMission', option: 'approve' });
      }
      return;
    }

    if (stage === 'onMission') {
      for (const action of this.game.currentMission.data.actions) {
        if (action.value === 'unvoted' && auto.has(action.player.userID)) {
          this.recordAutoMove(action.player.userID, {
            method: 'actionOnMission',
            result: action.player.role.validMissionResult[0],
          });
        }
      }
      return;
    }

    const active = this.game.players.find((player) => player.features.waitForAction && auto.has(player.userID));
    if (stage === 'checkLoyalty' && active) {
      const target = this.game.players.find((player) => {
        if (player.userID === active.userID) return false;
        if (active.features.ladyOfLake === 'active') return player.features.ladyOfLake === undefined;
        if (active.features.ladyOfSea === 'active') return player.features.ladyOfSea === undefined;
        return true;
      });
      if (target) {
        this.recordAutoMove(active.userID, { method: 'selectPlayer', playerID: target.userID });
        this.recordAutoMove(active.userID, { method: 'checkLoyalty' });
      }
    } else if (stage === 'announceLoyalty' && active) {
      this.recordAutoMove(active.userID, { method: 'announceLoyalty', loyalty: 'good' });
    } else if (stage === 'useExcalibur' && active) {
      this.recordAutoMove(active.userID, { method: 'useExcalibur' });
    } else if (stage === 'discardMissionCard' && auto.has(this.game.leader.userID)) {
      const target = this.game.currentMission.data.actions.find(
        (action) => action.player.userID !== this.game.leader.userID && action.value !== 'unvoted' && !action.discarded,
      );
      if (target) {
        this.recordAutoMove(this.game.leader.userID, { method: 'selectPlayer', playerID: target.player.userID });
        this.recordAutoMove(this.game.leader.userID, { method: 'discardMissionCard' });
      }
    } else if (stage === 'giveExcalibur' && auto.has(this.game.leader.userID)) {
      const target = this.game.players.find(
        (player) => player.userID !== this.game.leader.userID && player.features.isSent,
      );
      if (target) {
        this.recordAutoMove(this.game.leader.userID, { method: 'selectPlayer', playerID: target.userID });
        this.recordAutoMove(this.game.leader.userID, { method: 'giveExcalibur' });
      }
    } else if (stage === 'assassinate' && active) {
      const assassin = this.game.addons.assassin;
      const type = assassin?.progressData?.type ?? assassin?.addonData.assassin?.assassinateTargets?.[0];
      const targets = this.game.players.filter(
        (player) => player.role.loyalty === 'good' && player.userID !== active.userID,
      );
      const targetCount = type === 'lovers' ? 2 : 1;
      if (type && targets.length >= targetCount) {
        for (const target of targets.slice(0, targetCount)) {
          this.recordAutoMove(active.userID, { method: 'selectPlayer', playerID: target.userID });
        }
        const customRole = assassin?.progressData?.possibleTargets?.[0];
        this.recordAutoMove(
          active.userID,
          customRole ? { method: 'assassinate', type, customRole } : { method: 'assassinate', type },
        );
      }
    }
  }

  recoverySnapshot(): GameRecoverySnapshot | undefined {
    return this.recovery && { ...structuredClone(this.recovery), fingerprint: this.recoveryFingerprint() };
  }

  static restore(io: Server, roomID: string, snapshot: GameRecoverySnapshot): GameManager {
    if (snapshot.version !== 1 || !/^[a-f0-9]{64}$/.test(snapshot.seed)) throw Error('Unsupported game checkpoint');
    const manager = new GameManager(
      snapshot.players,
      snapshot.options,
      io,
      roomID,
      snapshot.selectedRoles,
      false,
      snapshot,
    );
    for (const action of snapshot.actions) manager.recordRecoveryAction(action);
    // Version 1 checkpoints written before takeover did not hash the two new fields.
    const matches =
      manager.matchesCheckpoint(snapshot.fingerprint) || manager.matchesLegacyAssassinCheckpoint(snapshot.fingerprint);
    if (!matches || manager.game.stage === 'end') {
      throw Error('Game checkpoint did not reproduce an active game');
    }
    manager.game.runtime.replaying = false;
    manager.game.timer.armCurrentTimer();
    manager.initRoomState();
    return manager;
  }

  private matchesCheckpoint(fingerprint: string, visibility = this.game.visibleRolesState): boolean {
    return (
      fingerprint === this.recoveryFingerprint(true, visibility) ||
      fingerprint === this.recoveryFingerprint(false, visibility)
    );
  }

  // v2026.12.20 omitted the assassin from teammates' clues. Earlier games
  // also omitted that seat from Merlin's clues. Only modify the comparison copy.
  private matchesLegacyAssassinCheckpoint(fingerprint: string): boolean {
    const { players, visibleRolesState } = this.game;
    const assassin = players.find((p) => p.role.role === 'assassin');
    if (!assassin) return false;
    const previous = structuredClone(visibleRolesState);
    for (const { role, userID } of players) {
      if (
        role.loyalty === 'evil' &&
        role.visibility.assassin === 'evil' &&
        previous[userID]?.[assassin.userID] === 'evil'
      ) {
        delete previous[userID][assassin.userID];
      }
    }
    if (this.matchesCheckpoint(fingerprint, previous)) return true;
    for (const player of players) {
      if (player.role.role === 'merlin' && previous[player.userID]?.[assassin.userID] === 'evil') {
        delete previous[player.userID][assassin.userID];
      }
    }
    return this.matchesCheckpoint(fingerprint, previous);
  }

  private recoveryFingerprint(includeTakeover = true, visibleRolesState = this.game.visibleRolesState): string {
    const { stage, turn, round, players, result, addonsData, vote, missions, timer } = this.game;
    return createHash('sha256')
      .update(
        JSON.stringify({
          stage,
          turn,
          round,
          result,
          addonsData,
          visibleRolesState,
          players: players.map((player) => ({ id: player.userID, role: player.role.role, features: player.features })),
          vote: vote?.data.votes.map(({ player, value, preVote }) => [player.userID, value, preVote]),
          missions: missions.map((mission) => ({
            stage: mission.stage,
            actions: mission.data.actions.map(({ player, value }) => [player.userID, value]),
          })),
          ...(includeTakeover && {
            timeoutCounts: this.game.timeoutCounts,
            autoPlayPlayers: this.game.autoPlayPlayers,
          }),
          timer: timer.recoveryState(),
          history: this.roomState.history.map((entry) => entry({ game: this.game })),
        }),
      )
      .digest('hex');
  }

  private recordRecoveryAction(action: RecoveryAction) {
    // Append before applying: a timer-triggered takeover can submit another
    // recovery action while this action is transitioning to the next stage.
    // Recording first preserves the same chronological order during replay.
    const recoveryStart = this.recovery?.actions.length;
    this.recovery?.actions.push(structuredClone(action));
    try {
      this.game.runtime.at(action.at, () => {
        if ('expiredTimer' in action) this.game.timer.expire(action.expiredTimer);
        else this.applyGameMethod(action.player, action.move);
      });
    } catch (error) {
      // A rejected client move must not remain in the private recovery log.
      // Also discard any nested actions emitted before the failure surfaced.
      if (recoveryStart !== undefined) this.recovery?.actions.splice(recoveryStart);
      throw error;
    }
    if (!this.game.runtime.replaying) this.onRecoveryChanged?.();
  }

  /**
   * Initializing the state room
   */
  initRoomState(): void {
    (<Partial<TRoomState>>this.roomState) = {
      uuid: this.roomID,
      stage: this.game.stage,
      vote: this.game.turn,
      mission: this.game.round,
      settings: this.game.settings,
      result: this.game.result,
      addonsData: this.game.addonsData,
      features: this.game.features,
      timer: this.game.timer.getTimerState(),
    };

    this.roomState = {
      ...this.roomState,
      ...this.prepareHistoryAndPlayerForRoomState(),
    };
  }

  /**
   * Handler, the state of the game has changed, need to update the state of the room
   */
  gameStateChanged(): void {
    if (!this.roomState || !this.game) {
      return;
    }
    this.revision += 1;

    this.roomState.stage = this.game.stage;

    this.roomState = {
      ...this.roomState,
      ...this.prepareHistoryAndPlayerForRoomState(),
    };

    this.roomState.vote = this.game.turn;

    this.roomState.mission = this.game.round;

    this.roomState.result = this.game.result;

    this.roomState.addonsData = this.game.addonsData;

    this.roomState.timer = this.game.timer.getTimerState();
    this.roomState.timeoutCounts = { ...this.game.timeoutCounts };
    this.roomState.autoPlayPlayers = [...this.game.autoPlayPlayers];

    if (this.game.runtime.replaying) return;
    if (this.game.result) {
      eventBus.emit('roomUpdated', this.roomID);
    }

    if (this.game.stage === 'end' && !this.ended) {
      this.ended = true;
      eventBus.emit('gameEnded', this.roomID);
    }

    this.sendNewStateToUsers();
    this.onStateChanged?.();
  }

  prepareHistoryAndPlayerForRoomState(): Pick<TRoomState, 'history' | 'players' | 'missionState'> {
    const missionsState: MissionWithResult[] = _.cloneDeep(this.roomState.settings.missions);

    this.game.history
      .filter((el): el is Mission => el.type === 'mission')
      .forEach((mission, index) => {
        const data = mission.calculateMissionData();

        missionsState[index].hidden = data.hidden;
        missionsState[index].fails = data.fails;
        missionsState[index].result = data.result;
      });

    return {
      history: this.game.history.map((el, index) => {
        if (this.game.features.hiddenHistory && this.game.stage !== 'end' && index !== this.game.history.length - 1) {
          const currentHistoryIndex = this.roomState.history.length;

          if (index < currentHistoryIndex && el.canBeHidden) {
            return () => ({ type: 'hidden' });
          }
        }

        return el.dataForManager.bind(el);
      }),
      missionState: missionsState,
      players: this.game.players.map((player) => {
        return {
          id: player.userID,
          index: player.index,
          name: '', // Placeholder, will be filled on frontend
          features: player.features,
        };
      }),
    };
  }

  /**
   * Sends the new game state to all users
   */
  sendNewStateToUsers(): void {
    this.game.players.forEach((player) => {
      this.io.to(userChannel(player.userID)).emit('gameUpdated', this.prepareStateForUser(player.userID));
    });

    this.io
      .except(this.game.players.map((player) => userChannel(player.userID)))
      .to(roomChannel(this.roomID))
      .emit('gameUpdated', this.prepareStateForUser());
  }

  /**
   * Transform a state of rooms into a state for a specific user
   *
   * @param [userID] - the ID of the user to prepare the state for
   */
  prepareStateForUser(userID?: string): VisualGameState {
    return {
      revision: this.revision,
      result: this.roomState.result,
      uuid: this.roomState.uuid,
      stage: this.roomState.stage,
      vote: this.roomState.vote,
      mission: this.roomState.mission,
      settings: this.roomState.settings,
      addonsData: this.roomState.addonsData,
      features: this.roomState.features,
      timer: this.roomState.timer,
      // Timeout streaks and takeover status are private to the seat owner.
      timeoutCounts: userID ? { [userID]: this.game.timeoutCounts[userID] ?? 0 } : {},
      autoPlayPlayers: userID && this.game.autoPlayPlayers.includes(userID) ? [userID] : [],
      missionState: this.roomState.missionState,
      history: this.roomState.history.map((el) => el({ game: this.game, userID })),
      players: this.roomState.players.map((player, index) => {
        const playerData: Player = { ...player, role: this.getPlayerVisibleRole(player.id, userID) };

        if (player.id !== userID && this.game.stage !== 'assassinate' && this.game.stage !== 'end') {
          const { isAssassin: _privateAssassin, ...features } = playerData.features;
          playerData.features = features;
        }

        if (player.id === userID) {
          playerData.validMissionsResult = this.game.players[index].role.validMissionResult;
        }

        return playerData;
      }),
    };
  }

  getPlayerVisibleRole(playerID: string, userID?: string): TVisibleRole {
    // Role known for all -> Role known for user -> Self Role -> Role known for role -> unknown
    let role: TVisibleRole | undefined = this.game.getVisibleRoleState('all', playerID);

    if (!role && userID) {
      role = this.game.getVisibleRoleState(userID, playerID);
    }

    role = role ?? 'unknown';

    return role;
  }

  callGameMethods(userID: string, params: TGameMethodsParams): void {
    this.recordRecoveryAction({ at: Date.now(), player: userID, move: params });
  }

  private applyGameMethod(userID: string, params: TGameMethodsParams): void {
    switch (params.method) {
      // Core game methods
      case 'voteForMission':
        this.game.voteForMission(userID, params.option);
        break;

      case 'selectPlayer':
        this.game.selectPlayer(userID, params.playerID);
        break;

      case 'sentSelectedPlayers':
        this.game.sentSelectedPlayers(userID);
        break;

      case 'actionOnMission':
        this.game.actionOnMission(userID, params.result);
        break;

      // Addon-specific methods
      case 'assassinate':
        this.ensureAddonExists(this.game.addons.assassin, 'assassin');
        this.game.addons.assassin.assassinate(userID, params.type, params.customRole);
        break;

      case 'giveExcalibur':
        this.ensureAddonExists(this.game.addons.excalibur, 'excalibur');
        this.game.addons.excalibur.giveExcalibur(userID);
        break;

      case 'discardMissionCard':
        this.ensureAddonExists(this.game.addons.trapper, 'trapper');
        this.game.addons.trapper.discardMissionCard(userID);
        break;

      case 'useExcalibur':
        this.ensureAddonExists(this.game.addons.excalibur, 'excalibur');
        this.game.addons.excalibur.useExcalibur(userID);
        break;

      case 'witchAbility':
        this.ensureAddonExists(this.game.addons.witch, 'witch');
        this.game.addons.witch.useWitchAbility(userID, params.result);
        break;

      case 'givePlotCard':
        this.ensureAddonExists(this.game.addons.plotCards, 'plot cards');
        this.game.addons.plotCards.giveCardToPlayer(userID);
        break;

      // Loyalty-related methods
      case 'checkLoyalty':
        this.handleLoyaltyAction(userID, 'checkLoyalty');
        break;

      case 'revealLoyalty':
        this.handleLoyaltyAction(userID, 'revealLoyalty');
        break;

      case 'announceLoyalty':
        this.handleLoyaltyAction(userID, 'announceLoyalty', {
          loyalty: params.loyalty,
        });
        break;

      // Plot card methods
      case 'preVote': {
        const activeCard = this.getActivePlotCard(params.cardID, userID);

        if (isChargeCard(activeCard)) {
          activeCard.makeVote(params.option);
        } else {
          throw new Error(`Active card ${activeCard.name} does not support pre-voting`);
        }
        break;
      }

      case 'useLeadToVictory':
        this.handlePlotCardAction(
          'lead to victory',
          isLeadToVictoryCard,
          (card) => card.leadToVictory(userID, params.use),
          params.cardID,
          userID,
        );
        break;

      case 'useAmbush':
        this.handlePlotCardAction('ambush', isAmbushCard, (card) => card.ambush(), params.cardID, userID);
        break;

      case 'useRestoreHonor': {
        this.handlePlotCardAction(
          'restore honor',
          isRestoreHonorCard,
          (card) => {
            // Get the selected player from the game
            const selectedPlayers = this.game.players.filter((player) => player.features.isSelected);

            if (selectedPlayers.length !== 1) {
              throw new Error('You must select exactly one player to use restore honor');
            }

            const targetPlayerId = selectedPlayers[0].userID;
            card.restoreHonor(params.cardID, targetPlayerId, userID);
          },
          params.restoreHonorCardID,
          userID,
        );
        break;
      }

      // Custom timer methods
      case 'setCustomTimerDuration':
        this.game.timer.setCustomTimerDuration(params.durationSeconds);
        break;

      case 'setCustomTimerPlayer':
        this.game.timer.setCustomTimerPlayer(params.playerID);
        break;

      case 'nextCustomTimerPlayer':
        this.game.timer.nextCustomTimerPlayer();
        break;

      case 'startCustomTimer':
        this.game.timer.startCustomTimer(params.durationSeconds);
        break;

      case 'addCustomTimerTime':
        this.game.timer.addCustomTimerTime(params.additionalSeconds);
        break;

      case 'stopCustomTimer':
        this.game.timer.clearTimer();
        break;

      case 'cancelAutoPlay':
        if (params.playerID !== userID) throw new Error('Can only cancel your own AI takeover');
        this.game.cancelAutoPlay(userID);
        break;

      case 'useKingReturns':
        this.handlePlotCardAction(
          'king returns',
          isKingReturnsCard,
          (card) => card.kingReturns(params.use),
          params.cardID,
          userID,
        );
        break;

      case 'useWeFoundYou':
        this.handlePlotCardAction(
          'we found you',
          isWeFoundYouCard,
          (card) => {
            if (params.use) {
              // Get the selected player if use is true
              const selectedPlayers = this.game.players.filter((player) => player.features.isSelected);

              if (selectedPlayers.length !== 1) {
                throw new Error('You must select exactly one player to use We Found You');
              }

              const selectedPlayer = this.game.findPlayerByID(selectedPlayers[0].userID);
              card.weFoundYou(userID, true, selectedPlayer);
            } else {
              card.weFoundYou(userID, false, undefined);
            }
          },
          params.cardID,
          userID,
        );
        break;
    }
  }

  /**
   * Ensures that an addon exists, throws an error if it doesn't
   */
  private ensureAddonExists<T>(addon: T | undefined, addonName: string): asserts addon is T {
    if (!addon) {
      throw new Error(`You can't use ${addonName} in game without ${addonName} addon`);
    }
  }

  /**
   * Gets the active plot card and ensures it exists
   */
  /**
   * Gets the active plot card with the specified ID and ensures it exists
   */
  private getActivePlotCard(cardID?: string, playerID?: string): TPlotCard {
    this.ensureAddonExists(this.game.addons.plotCards, 'plot cards');

    // If no cardID is provided, maintain backward compatibility
    if (!cardID) {
      // Find any active card for the player if playerID is provided
      if (playerID) {
        const playerCards = this.game.addons.plotCards.activeCards.filter((card) => card.ownerID === playerID);

        if (playerCards.length > 0) {
          return playerCards[0];
        }
      }

      // Otherwise, just return the first active card
      if (this.game.addons.plotCards.activeCards.length > 0) {
        return this.game.addons.plotCards.activeCards[0];
      }

      throw new Error('No active cards found');
    }

    // Find the specific card with the given ID
    const card = this.game.addons.plotCards.activeCards.find((card) => card.id === cardID);

    if (!card) {
      throw new Error(`No active card found with ID ${cardID}`);
    }

    // If playerID is provided, validate ownership
    if (playerID && card.ownerID !== playerID) {
      throw new Error(`Card with ID ${cardID} is not owned by player ${playerID}`);
    }

    return card;
  }

  /**
   * Validates and executes a plot card action
   */
  /**
   * Validates and executes a plot card action
   */
  private handlePlotCardAction<T extends TPlotCard>(
    cardName: string,
    typeGuard: (card: TPlotCard) => card is T,
    action: (card: T) => void,
    cardID: string,
    playerID: string,
  ): void {
    const activeCard = this.getActivePlotCard(cardID, playerID);

    if (typeGuard(activeCard)) {
      action(activeCard);
    } else {
      throw new Error(`Active card ${activeCard.name} is not ${cardName}`);
    }
  }

  /**
   * Handles loyalty-related actions
   */
  private handleLoyaltyAction(
    userID: string,
    method: 'checkLoyalty' | 'revealLoyalty' | 'announceLoyalty',
    params?: { loyalty: TLoyalty | TRoles; cardID?: string },
  ): void {
    const activeType = this.getActiveLoyaltyCheckerType();

    if (activeType === 'plot-card') {
      if (method === 'checkLoyalty') {
        this.checkLoyaltyFromCard(userID, params?.cardID);
        return;
      } else if (method === 'revealLoyalty') {
        this.revealLoyaltyFromCard(userID, params?.cardID);
        return;
      } else if (method === 'announceLoyalty' && params) {
        this.announceLoyaltyFromCard(userID, params.loyalty, params.cardID);
        return;
      }

      return;
    }

    if (this.game.addons[activeType]) {
      if (method === 'checkLoyalty') {
        this.game.addons[activeType].checkLoyalty(userID);
        return;
      } else if (method === 'announceLoyalty' && params) {
        this.game.addons[activeType].announceLoyalty(userID, params.loyalty);
        return;
      }
    }

    throw new Error(`You can't use ${method} in this game with the current active features`);
  }

  /**
   * Gets the active loyalty checker type
   */
  private getActiveLoyaltyCheckerType() {
    // Check player features first
    for (const player of this.game.players) {
      if (player.features.ladyOfLake === 'active') {
        return 'ladyOfLake';
      }
      if (player.features.ladyOfSea === 'active') {
        return 'ladyOfSea';
      }
      if (player.features.witchLoyalty === 'active') {
        return 'witch';
      }
    }

    // Check for plot cards with loyalty checker
    if (this.game.addons.plotCards?.activeCards.some((card) => card.loyaltyChecker)) {
      return 'plot-card';
    }

    throw new Error('There is no active loyalty check');
  }

  /**
   * Checks loyalty from a plot card
   */
  private checkLoyaltyFromCard(userID: string, cardID?: string): void {
    // Find the card with the loyalty checker
    const cards = this.game.addons.plotCards!.activeCards.filter((card) => card.loyaltyChecker);

    // If cardID is provided, find that specific card
    const card = cardID ? cards.find((c) => c.id === cardID) : cards[0];

    if (!card) {
      throw new Error('No active card with loyalty checker found');
    }

    const owner = this.game.findPlayerByID(card.ownerID!);
    if (this.game.selectedPlayers.length !== 1) {
      throw new Error('Only one player can be selected to check loyalty');
    }

    card.loyaltyChecker!.checkLoyalty(userID, owner, this.game.selectedPlayers[0]);
  }

  /**
   * Reveals loyalty from a plot card
   */
  private revealLoyaltyFromCard(userID: string, cardID?: string): void {
    // Find the card with the loyalty checker
    const cards = this.game.addons.plotCards!.activeCards.filter((card) => card.loyaltyChecker);

    // If cardID is provided, find that specific card
    const card = cardID ? cards.find((c) => c.id === cardID) : cards[0];

    if (!card) {
      throw new Error('No active card with loyalty checker found');
    }

    const owner = this.game.findPlayerByID(card.ownerID!);
    if (this.game.selectedPlayers.length !== 1) {
      throw new Error('Only one player can be selected to reveal loyalty to');
    }

    card.loyaltyChecker!.revealLoyalty(userID, owner, this.game.selectedPlayers[0]);
  }

  /**
   * Gets loyalty from a plot card
   */
  private getLoyaltyFromCard(userID: string, cardID?: string): TLoyalty | TRoles {
    // Find the card with the loyalty checker
    const cards = this.game.addons.plotCards!.activeCards.filter((card) => card.loyaltyChecker);

    // If cardID is provided, find that specific card
    const card = cardID ? cards.find((c) => c.id === cardID) : cards[0];

    if (!card) {
      throw new Error('No active card with loyalty checker found');
    }

    return card.loyaltyChecker!.getLoyalty(userID, this.game.selectedPlayers[0]);
  }

  /**
   * Announces loyalty from a plot card
   */
  private announceLoyaltyFromCard(userID: string, loyalty: TLoyalty | TRoles, cardID?: string): void {
    // Find the card with the loyalty checker
    const cards = this.game.addons.plotCards!.activeCards.filter((card) => card.loyaltyChecker);

    // If cardID is provided, find that specific card
    const card = cardID ? cards.find((c) => c.id === cardID) : cards[0];

    if (!card) {
      throw new Error('No active card with loyalty checker found');
    }

    card.loyaltyChecker!.announceLoyalty(userID, this.game.selectedPlayers[0], loyalty);
  }

  getGameData<T extends TGetLoyaltyData>(userID: string, params: T['params']): T['result'] {
    const activeType = this.getActiveLoyaltyCheckerType();

    switch (params.method) {
      case 'getLoyalty':
        if (activeType === 'plot-card') {
          return this.getLoyaltyFromCard(userID, params.cardID);
        }

        if (this.game.addons[activeType]) {
          return this.game.addons[activeType].getLoyalty(userID);
        }

        throw new Error('You cant get loyalty');
    }
  }
}
