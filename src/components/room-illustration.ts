/**
 * Simple one-point-perspective room drawings used on the landing page to
 * demo the before/after slider without shipping sample photos.
 */
const shell = `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#cfe3ef"/><stop offset="1" stop-color="#eef5f8"/>
    </linearGradient>
    <linearGradient id="light" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <polygon points="0,0 600,0 450,80 150,80" fill="#efece6"/>
  <polygon points="0,0 150,80 150,280 0,400" fill="#ebe6dc"/>
  <polygon points="600,0 450,80 450,280 600,400" fill="#e4ddd0"/>
  <rect x="150" y="80" width="300" height="200" fill="#f3efe8"/>
  <polygon points="150,280 450,280 600,400 0,400" fill="#d9c3a0"/>
  <g stroke="#c9b08a" stroke-width="1">
    <line x1="210" y1="280" x2="120" y2="400"/><line x1="270" y1="280" x2="240" y2="400"/>
    <line x1="330" y1="280" x2="360" y2="400"/><line x1="390" y1="280" x2="480" y2="400"/>
    <line x1="85" y1="332" x2="515" y2="332"/>
  </g>
  <polygon points="150,280 450,280 450,274 150,274" fill="#fbf9f5"/>
  <polygon points="0,400 150,280 150,274 0,392" fill="#f6f3ee"/>
  <polygon points="600,400 450,280 450,274 600,392" fill="#efebe4"/>
  <rect x="226" y="106" width="148" height="118" fill="#fff"/>
  <rect x="233" y="113" width="134" height="104" fill="url(#sky)"/>
  <path d="M233 190 q30 -18 60 -6 q30 12 74 -4 v37 h-134z" fill="#b9d3b0" opacity="0.8"/>
  <line x1="300" y1="113" x2="300" y2="217" stroke="#fff" stroke-width="5"/>
  <line x1="233" y1="165" x2="367" y2="165" stroke="#fff" stroke-width="5"/>
  <rect x="222" y="222" width="156" height="6" fill="#fff"/>
  <polygon points="480,131 530,123 530,344 480,304" fill="#f7f4ef" stroke="#d6cfc2" stroke-width="3"/>
  <circle cx="522" cy="236" r="3" fill="#a08f73"/>
  <polygon points="233,113 367,113 470,400 130,400" fill="url(#light)" opacity="0.5"/>
  <circle cx="300" cy="40" r="10" fill="#fff" stroke="#e2ddd3"/>
`;

const staged = `
  <polygon points="58,122 112,142 112,212 58,206" fill="#fff" stroke="#3b3a36" stroke-width="3"/>
  <polygon points="66,131 104,146 104,204 66,199" fill="#b08d57" opacity="0.55"/>
  <circle cx="84" cy="165" r="10" fill="#2f5d62" opacity="0.7"/>
  <polygon points="190,302 410,302 490,372 110,372" fill="#e8dcc6"/>
  <polygon points="200,308 400,308 470,366 130,366" fill="none" stroke="#c9b48f" stroke-width="3"/>
  <rect x="200" y="222" width="200" height="40" rx="10" fill="#7f877d"/>
  <rect x="210" y="228" width="58" height="32" rx="8" fill="#a3aa9f"/>
  <rect x="271" y="228" width="58" height="32" rx="8" fill="#a3aa9f"/>
  <rect x="332" y="228" width="58" height="32" rx="8" fill="#a3aa9f"/>
  <rect x="196" y="254" width="208" height="30" rx="8" fill="#8d9589"/>
  <rect x="186" y="238" width="22" height="50" rx="8" fill="#737b71"/>
  <rect x="392" y="238" width="22" height="50" rx="8" fill="#737b71"/>
  <rect x="222" y="232" width="30" height="24" rx="6" fill="#d9a441" transform="rotate(-8 237 244)"/>
  <rect x="350" y="232" width="30" height="24" rx="6" fill="#f3efe6" transform="rotate(8 365 244)"/>
  <rect x="198" y="286" width="6" height="8" fill="#4a3a2a"/><rect x="396" y="286" width="6" height="8" fill="#4a3a2a"/>
  <ellipse cx="300" cy="336" rx="70" ry="13" fill="#000" opacity="0.08"/>
  <polygon points="244,316 356,316 370,330 230,330" fill="#6b4f36"/>
  <rect x="236" y="330" width="5" height="16" fill="#4a3a2a"/><rect x="359" y="330" width="5" height="16" fill="#4a3a2a"/>
  <circle cx="286" cy="318" r="7" fill="#e9e3d8"/><rect x="310" y="312" width="22" height="5" rx="2" fill="#2f5d62"/>
  <line x1="432" y1="292" x2="432" y2="196" stroke="#2b2b2b" stroke-width="3"/>
  <ellipse cx="432" cy="294" rx="12" ry="3" fill="#2b2b2b"/>
  <polygon points="416,196 448,196 442,172 422,172" fill="#f4ead3"/>
  <ellipse cx="432" cy="210" rx="40" ry="26" fill="#fff6dd" opacity="0.25"/>
  <polygon points="160,268 186,268 182,298 164,298" fill="#a4502b"/>
  <g fill="#5f7a4e">
    <ellipse cx="166" cy="246" rx="9" ry="22" transform="rotate(-25 166 246)"/>
    <ellipse cx="180" cy="242" rx="9" ry="24" transform="rotate(20 180 242)"/>
    <ellipse cx="173" cy="236" rx="8" ry="26"/>
  </g>
  <g transform="translate(60 300)">
    <ellipse cx="45" cy="78" rx="48" ry="8" fill="#000" opacity="0.08"/>
    <rect x="4" y="10" width="80" height="40" rx="14" fill="#c8ae82"/>
    <rect x="0" y="36" width="90" height="30" rx="10" fill="#d8c09a"/>
    <rect x="10" y="64" width="5" height="14" fill="#4a3a2a"/><rect x="75" y="64" width="5" height="14" fill="#4a3a2a"/>
  </g>
`;

function toDataUri(body: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" width="1200" height="800">${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const emptyRoomSvg = toDataUri(shell);
export const stagedRoomSvg = toDataUri(shell + staged);
