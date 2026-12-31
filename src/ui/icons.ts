// Crisp inline SVG icons. Stroke-based with explicit fills so they render at any size.
const S = 'fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor" stroke="none"';

const ICONS: Record<string, string> = {
  // ── brands & weapons ──
  pistol: `<path d="M7 21h37l10 6-4 9H33l-5 8H18l-2-8-9-4z" ${F}/><path d="M22 36l-6 18h11l6-16" ${S}/><path d="M38 36l5 5" ${S}/>`,
  revolver: `<path d="M8 24h34l14 4-3 9H34l-4 6H20l-2-6-10-2z" ${F}/><circle cx="30" cy="30" r="7" ${S}/><path d="M18 38l-5 15h10l4-9" ${S}/>`,
  rifle: `<path d="M4 30l14-6h24l9-2 5 3-2 5H38l-3 7H26l-2-7H16l-4 12H5l4-11z" ${F}/><path d="M30 36l-2 13h7l3-13" ${S}/><path d="M42 24h10" ${S}/>`,
  smg: `<path d="M10 22h32l6 4v8H34l-3 8H20l-1-8h-9z" ${F}/><path d="M12 26H4v8h8" ${S}/><path d="M26 34l-1 16h8l2-16" ${S}/>`,
  shotgun: `<path d="M44 25h16v3H44zM44 30h16v3H44z" ${F}/><path d="M46 24H28l-4 4H10L4 42h12l6-8h26z" ${F}/><path d="M28 34l5 5" ${S}/>`,
  burst: `<path d="M6 30l12-5h24l8 3-2 6H38l-3 6h-8l-2-6h-8l-4 11H7l4-10z" ${F}/><path d="M32 22l2-10h5l-2 10M41 21l3-8h5l-3 9" ${F}/>`,
  crossbow: `<path d="M8 32h48" ${S}/><path d="M38 10c14 6 14 38 0 44" ${S}/><path d="M38 10L22 32l16 22" ${S}/><path d="M52 32l8-5v10z" ${F}/><path d="M14 24l10 8-10 8" ${S}/>`,
  sniper: `<path d="M3 31h11l8-5h18l6-2h15v5H47l-3 5H34l-3 6h-8l-2-6h-6l-4 12H5l5-12z" ${F}/><path d="M28 36l-2 13h7l3-13" ${S}/><rect x="29" y="16" width="19" height="6" rx="2" ${F}/><path d="M35 16v-3M43 16v-3" ${S}/>`,
  research: `<path d="M24 6h16v6l-3 3v11l16 25a4 4 0 0 1-4 6H15a4 4 0 0 1-4-6l16-25V15l-3-3z" ${S}/><path d="M16 43c8-5 15 3 23-1l7 10H14z" ${F}/><circle cx="27" cy="44" r="2.4" fill="#0c1118"/><circle cx="36" cy="40" r="1.8" fill="#0c1118"/>`,
  head: `<path d="M32 5C18 5 9 15 9 28c0 8 4 13 9 16l1 9h8l2-6h6l2 6h8l1-9c5-3 9-8 9-16C55 15 46 5 32 5z" ${F}/><circle cx="22" cy="28" r="5" fill="#0c1118"/><circle cx="42" cy="28" r="5" fill="#0c1118"/><path d="M24 46v8M32 46v8M40 46v8M22 42h20" stroke="#0c1118" stroke-width="3" stroke-linecap="round"/>`,
  minigun: `<rect x="12" y="22" width="22" height="20" rx="5" ${F}/><path d="M34 25h24M34 30h26M34 35h26M34 39h24" ${S}/><path d="M56 22v21" ${S}/><path d="M16 42l-3 14h12l2-14" ${S}/><path d="M12 26H4" ${S}/>`,
  shock: `<path d="M36 4L12 36h16l-4 24 28-36H36z" ${F}/>`,
  knife: `<path d="M56 8L30 12L10 38l10 4L50 16z" ${F}/><path d="M10 38l-4 6 12 12 6-8z" ${F}/><path d="M18 34l12 12" ${S}/>`,
  machete: `<path d="M58 6C36 8 20 20 10 36l8 6C28 26 42 18 58 6z" ${F}/><path d="M10 36L4 50l8 10 8-12z" ${F}/>`,
  katana: `<path d="M60 4C40 12 24 26 12 44l6 5C30 32 44 18 60 4z" ${F}/><path d="M12 44l-6 12 8 4 4-11z" ${F}/><path d="M8 42l12 10" ${S}/>`,
  hammer: `<path d="M8 18l12-10 26 16-12 18z" ${F}/><path d="M32 38L54 58" ${S}/><path d="M24 42l10 6" ${S}/><path d="M18 14l14 26M28 8l14 26" ${S}/>`,
  grenade: `<circle cx="32" cy="38" r="18" ${F}/><rect x="26" y="10" width="12" height="10" rx="2" ${F}/><path d="M38 12c8 0 12 5 12 12" ${S}/><path d="M20 34h24M24 46h16M32 20v36" ${S}/>`,
  molotov: `<path d="M26 24h12v8l6 10v16H20V42l6-10z" ${F}/><path d="M26 18h12v8H26z" ${F}/><path d="M32 14c-5-5 1-10 4-12 0 4 5 5 4 9-1 3-5 4-8 3z" ${F}/>`,
  medkit: `<rect x="8" y="14" width="48" height="38" rx="6" ${F}/><path d="M24 14v-5h16v5" ${S}/><path d="M32 24v18M23 33h18" stroke="#0c1118" stroke-width="5" stroke-linecap="round"/>`,
  mine: `<ellipse cx="32" cy="36" rx="22" ry="12" ${F}/><ellipse cx="32" cy="32" rx="11" ry="6" fill="#0c1118"/><path d="M32 14v8M14 16l6 6M50 16l-6 6" ${S}/><circle cx="32" cy="28" r="3" fill="#0c1118"/>`,
  drone: `<rect x="23" y="25" width="18" height="16" rx="5" ${F}/><path d="M12 16l12 10M52 16L40 26M12 48l12-10M52 48L40 38" ${S}/><ellipse cx="10" cy="14" rx="9" ry="3.5" ${F}/><ellipse cx="54" cy="14" rx="9" ry="3.5" ${F}/><ellipse cx="10" cy="50" rx="9" ry="3.5" ${F}/><ellipse cx="54" cy="50" rx="9" ry="3.5" ${F}/><circle cx="32" cy="33" r="3" fill="#0c1118"/>`,

  // ── upgrades & badges ──
  bullet: `<path d="M20 56c-4-8-4-20 0-28 5-10 9-18 12-22 3 4 7 12 12 22 4 8 4 20 0 28z" ${F}/><path d="M22 44h20" ${S}/>`,
  lightning: `<path d="M36 4L12 36h16l-4 24 28-36H36z" ${F}/>`,
  mag: `<path d="M20 8h24l4 46H16z" ${S}/><path d="M20 20h26M20 32h26M20 44h26" ${S}/><path d="M26 12l4-4 4 4 4-4 4 4" ${F}/>`,
  bandolier: `<path d="M8 46L46 8l10 10L18 56z" ${S}/><path d="M20 34l4 4M30 24l4 4M40 14l4 4" ${S}/>`,
  reload: `<path d="M52 32a20 20 0 1 1-6-14" ${S}/><path d="M52 8v12H40" ${S}/>`,
  speed: `<path d="M8 14l18 18L8 50M28 14l18 18-18 18" ${S}/>`,
  magnet: `<path d="M12 10v24a20 20 0 0 0 40 0V10H40v24a8 8 0 0 1-16 0V10z" ${S}/><path d="M12 22h12M40 22h12" ${S}/>`,
  recycle: `<path d="M30 8l8 14H22zM54 44l-16 0 8-14zM12 44l8-14 8 14z" ${S}/>`,
  boot: `<path d="M18 8h14v26l20 8c4 2 5 6 5 10H14V30l4-6z" ${F}/><path d="M18 44h38" ${S}/>`,
  heart: `<path d="M32 56S6 40 6 22C6 12 14 6 22 6c5 0 8 3 10 6 2-3 5-6 10-6 8 0 16 6 16 16 0 18-26 34-26 34z" ${F}/>`,
  split: `<path d="M32 56V32M32 32C32 18 20 16 10 10M32 32c0-14 12-16 22-22" ${S}/><path d="M42 6l12 2-4 12M10 8l12 2-4 12" ${S}/>`,
  chain: `<path d="M26 38a10 10 0 0 1 0-14l8-8a10 10 0 0 1 14 14l-5 5M38 26a10 10 0 0 1 0 14l-8 8a10 10 0 0 1-14-14l5-5" ${S}/>`,
  explosion: `<path d="M32 4l6 14 12-8-2 16 14 2-10 10 8 12-16-2-4 14-10-12-12 8 2-16-14-4 12-10-6-12 16 2z" ${F}/><circle cx="32" cy="32" r="6" fill="#0c1118"/>`,
  nova: `<circle cx="32" cy="32" r="9" ${F}/><path d="M32 4v12M32 48v12M4 32h12M48 32h12M12 12l8 8M44 44l8 8M52 12l-8 8M20 44l-8 8" ${S}/>`,
  crown: `<path d="M6 48L10 16l12 12L32 8l10 20 12-12 4 32z" ${F}/><path d="M8 54h48" ${S}/>`,
  glass: `<path d="M32 4L8 22l8 32 16 6 16-6 8-32z" ${S}/><path d="M32 4v26l-8 2 8 10-4 18M32 30l14 6" ${S}/>`,
  apex: `<path d="M32 6L58 54H6z" ${S}/><circle cx="32" cy="36" r="7" ${F}/><path d="M32 18v10" ${S}/>`,
  horizon: `<circle cx="32" cy="32" r="12" fill="#07090d" stroke="currentColor" stroke-width="3.2"/><ellipse cx="32" cy="32" rx="27" ry="9" ${S}/><ellipse cx="32" cy="32" rx="20" ry="6" transform="rotate(-28 32 32)" ${S}/>`,
  phoenix: `<path d="M32 58c-12-8-22-20-22-32 6 6 10 6 14 4C20 20 24 10 32 4c2 8 8 12 14 14-4 2-6 6-4 10 4-4 8-6 14-6-4 10-10 16-14 20 4 0 8-2 12-6 0 10-10 18-22 22z" ${F}/>`,
  ouroboros: `<path d="M50 14a24 24 0 1 0 4 34" ${S}/><path d="M54 6l-2 14-14-3" ${F}/><circle cx="32" cy="32" r="6" ${F}/>`,
  chronos: `<circle cx="32" cy="34" r="20" ${S}/><path d="M32 22v12l8 6" ${S}/><path d="M12 10l8 4M52 10l-8 4M6 30a28 12 0 0 0 52 0" ${S}/>`,
  heal: `<path d="M24 8h16v16h16v16H40v16H24V40H8V24h16z" ${F}/>`,
  wrench: `<path d="M50 6a14 14 0 0 0-16 19L8 51l5 5 26-26A14 14 0 0 0 58 14l-8 8-8-2-2-8z" ${F}/>`,

  // ── UI ──
  charm: `<path d="M32 4l20 16-6 32-14 8-14-8-6-32z" ${F}/><path d="M32 4l-6 20 6 36 6-36z" fill="rgba(255,255,255,0.28)"/><path d="M12 20h40" ${S}/>`,
  coin: `<circle cx="32" cy="32" r="25" ${S}/><circle cx="32" cy="32" r="17" ${S}/><path d="M25 40V24l7 9 7-9v16" ${S}/>`,
  skull: `<path d="M32 6C18 6 10 16 10 30c0 8 4 13 9 16v9h8v-6h4v6h4v-6h4v6h8v-9c5-3 9-8 9-16C56 16 46 6 32 6z" ${F}/><circle cx="23" cy="31" r="6" fill="#0c1118"/><circle cx="41" cy="31" r="6" fill="#0c1118"/><path d="M32 38l-4 7h8z" fill="#0c1118"/>`,
  crosshair: `<circle cx="32" cy="32" r="20" ${S}/><circle cx="32" cy="32" r="5" ${F}/><path d="M32 4v16M32 44v16M4 32h16M44 32h16" ${S}/>`,
  clock: `<circle cx="32" cy="32" r="24" ${S}/><path d="M32 18v15l10 6" ${S}/>`,
  eye: `<path d="M4 32c8-14 18-20 28-20s20 6 28 20c-8 14-18 20-28 20S12 46 4 32z" ${S}/><circle cx="32" cy="32" r="9" ${F}/>`,
  ticket: `<path d="M6 18h52v10a6 6 0 0 0 0 12v8H6v-8a6 6 0 0 0 0-12z" ${S}/><path d="M22 24v18" ${S}/><path d="M32 24h16M32 32h16M32 40h10" ${S}/>`,
  lens: `<circle cx="26" cy="26" r="16" ${S}/><path d="M38 38l18 18" ${S}/><circle cx="21" cy="21" r="4" ${F}/>`,
  scanner: `<path d="M8 20V8h12M56 20V8H44M8 44v12h12M56 44v12H44" ${S}/><circle cx="32" cy="32" r="10" ${S}/><path d="M32 14v8M32 42v8M14 32h8M42 32h8" ${S}/>`,
  reroll: `<path d="M46 14a22 22 0 1 0 8 20" ${S}/><path d="M50 6v14H36" ${S}/>`,
  sparkle: `<path d="M32 4c2 16 10 24 26 28-16 4-24 12-26 28-2-16-10-24-26-28 16-4 24-12 26-28z" ${F}/>`,
  shop: `<path d="M12 22h40l5 34H7z" ${F}/><path d="M22 24V18a10 10 0 0 1 20 0v6" ${S}/>`,
  pause: `<rect x="16" y="10" width="11" height="44" rx="2" ${F}/><rect x="37" y="10" width="11" height="44" rx="2" ${F}/>`,
  play: `<path d="M16 8l38 24-38 24z" ${F}/>`,
  settings: `<circle cx="32" cy="32" r="9" ${S}/><path d="M32 4v8M32 52v8M4 32h8M52 32h8M12 12l6 6M46 46l6 6M52 12l-6 6M18 46l-6 6" ${S}/><circle cx="32" cy="32" r="20" ${S}/>`,
  loadout: `<rect x="8" y="8" width="20" height="20" rx="3" ${S}/><rect x="36" y="8" width="20" height="20" rx="3" ${S}/><rect x="8" y="36" width="20" height="20" rx="3" ${S}/><rect x="36" y="36" width="20" height="20" rx="3" ${F}/>`,
  stats: `<path d="M10 54V34M24 54V14M38 54V26M52 54V6" ${S}/><path d="M4 58h56" ${S}/>`,
  lock: `<rect x="12" y="28" width="40" height="30" rx="5" ${F}/><path d="M22 28v-8a10 10 0 0 1 20 0v8" ${S}/><circle cx="32" cy="42" r="4" fill="#0c1118"/>`,
  check: `<path d="M8 34l14 14L56 14" ${S}/>`,
  arrow: `<path d="M8 32h46M38 14l18 18-18 18" ${S}/>`,
  close: `<path d="M12 12l40 40M52 12L12 52" ${S}/>`,
  fire: `<path d="M32 4c2 12 14 16 14 32a14 14 0 0 1-28 0c0-8 5-10 6-18 4 4 6 8 6 12 4-8 4-18 2-26z" ${F}/>`,
  trophy: `<path d="M18 8h28v18a14 14 0 0 1-28 0z" ${F}/><path d="M18 14H8c0 10 4 14 12 16M46 14h10c0 10-4 14-12 16M32 40v10M20 58h24M24 50h16v8" ${S}/>`,
  info: `<circle cx="32" cy="32" r="25" ${S}/><path d="M32 28v16" ${S}/><circle cx="32" cy="19" r="2.6" ${F}/>`,
  warn: `<path d="M32 6L60 54H4z" ${S}/><path d="M32 24v14" ${S}/><circle cx="32" cy="45" r="2.4" ${F}/>`,
  melee: `<path d="M54 8C36 12 22 24 14 40l8 8C30 34 42 22 54 8z" ${F}/><path d="M14 40L6 52l6 6 8-10z" ${F}/>`,
  utility: `<circle cx="32" cy="36" r="17" ${F}/><rect x="26" y="10" width="12" height="10" rx="2" ${F}/><path d="M38 12c8 0 11 5 11 12" ${S}/>`,
  ammo: `<rect x="10" y="20" width="44" height="34" rx="4" ${S}/><path d="M18 20v-8h8v8M28 20v-8h8v8M38 20v-8h8v8" ${S}/><path d="M16 34h32" ${S}/>`,
  weatherClear: `<path d="M40 12a22 22 0 1 0 12 34A18 18 0 0 1 40 12z" ${F}/><path d="M46 8l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" ${F}/>`,
  weatherOvercast: `<path d="M18 46a12 12 0 0 1 0-24 16 16 0 0 1 30-2 13 13 0 0 1-2 26z" ${F}/>`,
  weatherRain: `<path d="M16 38a11 11 0 0 1 2-22 15 15 0 0 1 28-2 12 12 0 0 1-2 24z" ${F}/><path d="M20 46l-4 10M32 46l-4 10M44 46l-4 10" ${S}/>`,
  weatherStorm: `<path d="M16 36a11 11 0 0 1 2-22 15 15 0 0 1 28-2 12 12 0 0 1-2 24z" ${F}/><path d="M34 36l-10 14h9l-5 12 15-18h-9z" ${F}/>`,
  weatherFog: `<path d="M10 20h44M6 30h52M12 40h40M8 50h48" ${S}/>`,
  dot: `<circle cx="32" cy="32" r="10" ${F}/>`,
  ribbon: `<path d="M32 30C26 20 15 15 6 18c2 11 11 18 23 18M32 30c6-10 17-15 26-12-2 11-11 18-23 18" ${S}/><path d="M32 30v6c0 10-6 17-13 22M32 36c0 10 6 17 13 22" ${S}/><circle cx="32" cy="28" r="5" ${F}/>`,
  swap: `<path d="M10 22h38M36 10l12 12-12 12M54 42H16M28 30L16 42l12 12" ${S}/>`,
};

export const icon = (name: string, cls = '') => {
  const key = name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  const body = ICONS[name] ?? ICONS[key] ?? ICONS.dot;
  return `<svg class="ico ${cls}" viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
};

export const hydrateIcons = (root: ParentNode = document) => {
  root.querySelectorAll<HTMLElement>('[data-ico]').forEach((el) => {
    const name = el.dataset.ico ?? 'dot';
    el.innerHTML = icon(name);
    el.classList.add('ico-wrap');
    el.removeAttribute('data-ico');
  });
};
