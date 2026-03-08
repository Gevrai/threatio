/**
 * THREATIO — Entry Point
 */
import { Game } from './Game';

async function main() {
  const container = document.getElementById('app');
  if (!container) throw new Error('No #app container found');

  const game = new Game(container);
  await game.init();

  // Expose for debugging
  (window as unknown as Record<string, unknown>).game = game;
}

main().catch(console.error);
