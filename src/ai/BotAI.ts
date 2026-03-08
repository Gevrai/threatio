/**
 * THREATIO — Bot AI System
 * 3-tier AI (Fodder/Rival/Warlord) that issues the same actions as players.
 * Runs on host, computed each tick.
 */
import { World, EntityId } from '@/ecs';
import type { GameStateManager } from '@/systems/GameStateManager';
import type { FleetOrder } from '@/systems/FleetMovementSystem';
import {
  PlanetComponent, OwnershipComponent, GarrisonComponent,
  SupplyComponent,
} from '@/components';
import type { PlayerComponent } from '@/components';
import { PlanetType, OrderType, BLITZ_LOCKOUT_TICKS } from '@/config';

type BotDifficulty = 'Fodder' | 'Rival' | 'Warlord';

interface BotState {
  playerId: number;
  difficulty: BotDifficulty;
  lastActionTick: number;
}

export class BotAI {
  private bots: BotState[] = [];

  registerBot(playerId: number, difficulty: BotDifficulty): void {
    this.bots.push({ playerId, difficulty, lastActionTick: 0 });
  }

  /** Run bot decisions for this tick. Returns fleet orders to execute. */
  think(gsm: GameStateManager): FleetOrder[] {
    const orders: FleetOrder[] = [];

    for (const bot of this.bots) {
      const player = this.findPlayer(gsm.world, bot.playerId);
      if (!player || player.eliminated) continue;

      const actionDelay = this.getActionDelay(bot.difficulty);
      if (gsm.tickCount - bot.lastActionTick < actionDelay) continue;

      const botOrders = this.decideMoves(gsm, bot);
      if (botOrders.length > 0) {
        orders.push(...botOrders);
        bot.lastActionTick = gsm.tickCount;
      }

      // BLITZ activation
      if (!player.blitzUsed && gsm.tickCount >= BLITZ_LOCKOUT_TICKS + this.getBlitzDelay(bot.difficulty)) {
        gsm.activateOrder({ playerId: bot.playerId, orderType: OrderType.BLITZ });
      }
    }

    return orders;
  }

  private decideMoves(gsm: GameStateManager, bot: BotState): FleetOrder[] {
    const world = gsm.world;
    const orders: FleetOrder[] = [];
    const ownedPlanets = this.getOwnedPlanets(world, bot.playerId);

    if (ownedPlanets.length === 0) return orders;

    for (const planetId of ownedPlanets) {
      const garrison = world.getComponent<GarrisonComponent>(planetId, 'Garrison')!;
      const planet = world.getComponent<PlanetComponent>(planetId, 'Planet')!;

      // Only act if we have enough armies
      const minArmies = this.getMinArmiesThreshold(bot.difficulty);
      if (garrison.armies < minArmies) continue;

      // Find best target among adjacent planets
      const target = this.selectTarget(world, planetId, bot);
      if (target === null) continue;

      // Decide how many armies to send
      const sendPercent = this.getSendPercent(bot.difficulty, garrison.armies, world, target);

      orders.push({
        playerId: bot.playerId,
        sourcePlanetId: planetId,
        targetPlanetId: target,
        armyPercent: sendPercent,
      });
    }

    // Limit orders per tick based on difficulty
    const maxOrders = bot.difficulty === 'Warlord' ? 3 : bot.difficulty === 'Rival' ? 2 : 1;
    return orders.slice(0, maxOrders);
  }

  private selectTarget(world: World, sourcePlanetId: EntityId, bot: BotState): EntityId | null {
    const planet = world.getComponent<PlanetComponent>(sourcePlanetId, 'Planet')!;
    const garrison = world.getComponent<GarrisonComponent>(sourcePlanetId, 'Garrison')!;

    let bestTarget: EntityId | null = null;
    let bestScore = -Infinity;

    for (const adjId of planet.adjacentPlanetIds) {
      if (!world.entityExists(adjId)) continue;
      const adjOwner = world.getComponent<OwnershipComponent>(adjId, 'Ownership');
      if (!adjOwner) continue;

      const adjGarrison = world.getComponent<GarrisonComponent>(adjId, 'Garrison');
      const adjPlanet = world.getComponent<PlanetComponent>(adjId, 'Planet');

      if (adjOwner.playerId === bot.playerId) continue; // Skip own planets

      let score = 0;

      // Neutral planets are desirable early
      if (adjOwner.playerId === null) {
        score += 20;
        // Prefer planets with low garrisons
        score += 10 - (adjGarrison?.armies ?? 0);
      } else {
        // Enemy planets
        score += 15;
        // Prefer weakly defended
        score += 10 - (adjGarrison?.armies ?? 0) * 0.5;

        // Capitals are high value
        if (adjPlanet?.planetType === PlanetType.Capital) {
          score += 30;
        }
      }

      // Type bonuses
      if (adjPlanet?.planetType === PlanetType.ForgeWorld) score += 10;
      if (adjPlanet?.planetType === PlanetType.CommandRelay) score += 15;

      // Warlord: better evaluation
      if (bot.difficulty === 'Warlord') {
        // Check if we can win combat
        if (adjGarrison && garrison.armies * 0.5 > adjGarrison.armies) {
          score += 20;
        }
      }

      // Randomization based on difficulty
      const noise = bot.difficulty === 'Fodder' ? Math.random() * 30 :
                     bot.difficulty === 'Rival' ? Math.random() * 15 : Math.random() * 5;
      score += noise;

      if (score > bestScore) {
        bestScore = score;
        bestTarget = adjId;
      }
    }

    return bestTarget;
  }

  private getActionDelay(difficulty: BotDifficulty): number {
    switch (difficulty) {
      case 'Fodder': return 6;   // 3 seconds
      case 'Rival': return 3;    // 1.5 seconds
      case 'Warlord': return 2;  // 1 second
    }
  }

  private getBlitzDelay(difficulty: BotDifficulty): number {
    switch (difficulty) {
      case 'Fodder': return 40;  // 20 seconds after lockout
      case 'Rival': return 10;
      case 'Warlord': return 2;
    }
  }

  private getMinArmiesThreshold(difficulty: BotDifficulty): number {
    switch (difficulty) {
      case 'Fodder': return 6;
      case 'Rival': return 4;
      case 'Warlord': return 3;
    }
  }

  private getSendPercent(difficulty: BotDifficulty, armies: number, world: World, targetId: EntityId): number {
    const targetGarrison = world.getComponent<GarrisonComponent>(targetId, 'Garrison');
    const targetArmies = targetGarrison?.armies ?? 0;

    if (difficulty === 'Warlord') {
      // Smart: send enough to win plus margin
      const needed = targetArmies * 1.3;
      return Math.min(0.8, Math.max(0.4, needed / armies));
    }

    switch (difficulty) {
      case 'Fodder': return 0.5;
      case 'Rival': return 0.5 + Math.random() * 0.2;
      default: return 0.5;
    }
  }

  private getOwnedPlanets(world: World, playerId: number): EntityId[] {
    return world.query('Planet', 'Ownership', 'Garrison').filter(id => {
      const owner = world.getComponent<OwnershipComponent>(id, 'Ownership')!;
      return owner.playerId === playerId;
    });
  }

  private findPlayer(world: World, playerId: number): PlayerComponent | null {
    for (const pId of world.query('Player')) {
      const p = world.getComponent<PlayerComponent>(pId, 'Player')!;
      if (p.playerId === playerId) return p;
    }
    return null;
  }
}
