import type { AdoptionStoryArt } from "./adoptionStories";

export function StoryArt({ art }: { art: AdoptionStoryArt }) {
  return (
    <svg
      className="adoption-story-svg"
      viewBox="0 0 280 156"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="4"
        y="4"
        width="272"
        height="148"
        rx="18"
        fill="#f6f1e2"
        stroke="#d9dccb"
        strokeWidth="2"
      />
      {art === "sofa" && (
        <>
          <rect x="26" y="42" width="102" height="58" rx="12" fill="#dce8d3" stroke="#283e32" strokeWidth="2" />
          <rect x="20" y="74" width="114" height="36" rx="10" fill="#44684f" stroke="#283e32" strokeWidth="2" />
          <rect x="166" y="34" width="76" height="52" rx="10" fill="#f2e5b3" stroke="#283e32" strokeWidth="2" />
          <circle cx="204" cy="56" r="10" fill="#fffdf6" />
          <circle cx="152" cy="116" r="18" fill="#e28743" stroke="#283e32" strokeWidth="2" />
          <path d="M138 106l2-14 11 8zM166 106l-2-14-11 8z" fill="#e28743" stroke="#283e32" strokeWidth="2" strokeLinejoin="round" />
          <path d="M145 115c2-2 4-2 6 0M155 115c2-2 4-2 6 0" stroke="#283e32" strokeWidth="2" strokeLinecap="round" />
          <path d="M168 122c14 0 22-6 20-14" stroke="#e28743" strokeWidth="5" strokeLinecap="round" />
          <line x1="28" y1="134" x2="252" y2="134" stroke="#c9d2be" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
      {art === "walk" && (
        <>
          <circle cx="222" cy="40" r="16" fill="#f2e5b3" />
          <path d="M18 118c44-16 84 6 128-6s78-16 116-2" stroke="#9db69a" strokeWidth="14" strokeLinecap="round" />
          <path d="M62 80c12-16 32-16 42 0l8 30H54z" fill="#44684f" stroke="#283e32" strokeWidth="2" />
          <circle cx="84" cy="58" r="14" fill="#f4dbc4" stroke="#283e32" strokeWidth="2" />
          <path d="M104 82c26 6 38 12 58 2" stroke="#a84521" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="184" cy="108" rx="28" ry="16" fill="#d99b52" stroke="#283e32" strokeWidth="2" />
          <circle cx="212" cy="96" r="13" fill="#d99b52" stroke="#283e32" strokeWidth="2" />
          <path d="M222 86l8 8-10 4z" fill="#283e32" />
          <circle cx="214" cy="94" r="2.2" fill="#283e32" />
          <path d="M168 120v12M196 120v12" stroke="#283e32" strokeWidth="4" strokeLinecap="round" />
        </>
      )}
      {art === "play" && (
        <>
          <path d="M24 128h232" stroke="#d9dccb" strokeWidth="3" strokeLinecap="round" />
          <path d="M44 102L116 44" stroke="#283e32" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M116 44c18 12 10 28 24 38" stroke="#a84521" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="144" cy="86" r="9" fill="#ba4f27" />
          <path d="M144 74l3-8M152 80l7-4" stroke="#f2e5b3" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="198" cy="106" rx="24" ry="16" fill="#fffdf6" stroke="#283e32" strokeWidth="2" />
          <circle cx="184" cy="84" r="16" fill="#fffdf6" stroke="#283e32" strokeWidth="2" />
          <path d="M172 72l2-12 10 7zM196 72l-2-12-10 7z" fill="#f4dbc4" stroke="#283e32" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="179" cy="83" r="2.2" fill="#283e32" />
          <circle cx="189" cy="83" r="2.2" fill="#283e32" />
          <path d="M222 108c14-12 20-26 12-34" stroke="#d9b589" strokeWidth="6" strokeLinecap="round" />
        </>
      )}
      {art === "family" && (
        <>
          <rect x="44" y="96" width="192" height="32" rx="14" fill="#dce8d3" stroke="#283e32" strokeWidth="2" />
          <circle cx="88" cy="64" r="14" fill="#f4dbc4" stroke="#283e32" strokeWidth="2" />
          <circle cx="122" cy="70" r="11" fill="#f4dbc4" stroke="#283e32" strokeWidth="2" />
          <path d="M68 106c4-22 36-22 40 0M108 106c4-18 28-18 32 0" fill="#44684f" stroke="#283e32" strokeWidth="2" />
          <ellipse cx="186" cy="104" rx="28" ry="15" fill="#d9a066" stroke="#283e32" strokeWidth="2" />
          <circle cx="208" cy="88" r="13" fill="#d9a066" stroke="#283e32" strokeWidth="2" />
          <ellipse cx="218" cy="91" rx="6" ry="5" fill="#fffdf6" />
          <path d="M196 86c2-2 5-2 7 0M208 86c2-2 5-2 7 0" stroke="#283e32" strokeWidth="2" strokeLinecap="round" />
          <path d="M150 48c0-6 9-10 13-3 4-7 13-3 13 3 0 8-13 15-13 15s-13-7-13-15z" fill="#ba4f27" />
        </>
      )}
      {art === "brush" && (
        <>
          <rect x="28" y="22" width="90" height="96" rx="8" fill="#d7e5e0" stroke="#283e32" strokeWidth="2" />
          <path d="M58 22v96M88 22v96M28 54h90M28 86h90" stroke="#44684f" strokeWidth="1.8" strokeOpacity="0.6" />
          <ellipse cx="192" cy="104" rx="30" ry="20" fill="#3a4c44" stroke="#283e32" strokeWidth="2" />
          <circle cx="176" cy="78" r="18" fill="#3a4c44" stroke="#283e32" strokeWidth="2" />
          <path d="M162 66l3-13 11 9zM190 66l-3-13-11 9z" fill="#3a4c44" stroke="#283e32" strokeWidth="2" strokeLinejoin="round" />
          <path d="M168 78c2-3 5-3 7 0M181 78c2-3 5-3 7 0" stroke="#f2e5b3" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="116" y="108" width="44" height="12" rx="6" fill="#ba4f27" stroke="#283e32" strokeWidth="2" />
          <path d="M124 102v6M132 102v6M140 102v6M148 102v6" stroke="#283e32" strokeWidth="2" strokeLinecap="round" />
          <line x1="22" y1="132" x2="258" y2="132" stroke="#c9d2be" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
