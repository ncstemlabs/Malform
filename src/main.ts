import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './style.css';
import { Game } from './game/Game';

async function boot() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('800 64px "Barlow Condensed"'),
        document.fonts.load('700 20px "Barlow Condensed"'),
        document.fonts.load('600 14px "Barlow Condensed"'),
        document.fonts.load('500 14px "Barlow Condensed"'),
        document.fonts.load('500 12px "JetBrains Mono"'),
        document.fonts.load('700 12px "JetBrains Mono"'),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);
  } catch {
    /* fall back to system fonts if a font fails to load */
  }
  try {
    const game = new Game();
    await game.init();
    (window as unknown as { __malform: { game: Game } }).__malform = { game };
  } catch (err) {
    console.error('Malform failed to start', err);
    const overlay = document.getElementById('overlay');
    if (overlay) {
      overlay.classList.add('active');
      overlay.innerHTML = `<div class="screen boot-error"><div class="modal-card"><span class="eyebrow red">BOOT FAILURE</span><h2>MALFORM COULD NOT START</h2><p>${String((err as Error)?.message ?? err)}</p><p>Reload the page. If the problem persists, clear this site's local storage.</p></div></div>`;
    }
  }
}

void boot();
