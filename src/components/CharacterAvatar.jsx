import { useId } from "react";
import boPortrait from "../assets/bo.webp";

/*
  Round SVG avatars for the story characters and Bo, the coach. All faces are
  drawn on a 64x64 grid. Speakers without a drawing get a colored circle with their
  first letter instead.
*/

// Alex: blue background, brown hair, orange shirt
function AlexFace() {
  return (
    <>
      <circle cx="32" cy="32" r="32" fill="#1cb0f6" />
      {/* Neck & shirt */}
      <rect x="26" y="44" width="12" height="10" rx="3" fill="#f5c9a0" />
      <path d="M12 64c2-11 10-16 20-16s18 5 20 16z" fill="#ff9600" />
      {/* Head */}
      <circle cx="32" cy="30" r="15" fill="#f9d7b5" />
      {/* Hair */}
      <path d="M17 28c0-11 7-16 16-16 9 0 15 6 14 15-4-5-10-6-16-6-5 0-10 2-14 7z" fill="#6b3e1f" />
      {/* Eyes & smile */}
      <circle cx="26.5" cy="31" r="2" fill="#3c3c3c" />
      <circle cx="37.5" cy="31" r="2" fill="#3c3c3c" />
      <path d="M26.5 37c3 3 8 3 11 0" stroke="#3c3c3c" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="22.5" cy="35.5" r="2.2" fill="#ffb3a7" opacity="0.7" />
      <circle cx="41.5" cy="35.5" r="2.2" fill="#ffb3a7" opacity="0.7" />
    </>
  );
}

// Sam: purple background, long hair, glasses, green shirt
function SamFace() {
  return (
    <>
      <circle cx="32" cy="32" r="32" fill="#ce82ff" />
      {/* Long hair behind */}
      <path d="M15 32c0-13 7-20 17-20s17 7 17 20v14H15z" fill="#2d1b14" />
      {/* Neck & shirt */}
      <rect x="26" y="44" width="12" height="10" rx="3" fill="#a8693f" />
      <path d="M12 64c2-11 10-16 20-16s18 5 20 16z" fill="#58cc02" />
      {/* Head */}
      <circle cx="32" cy="30" r="14.5" fill="#c68457" />
      {/* Fringe */}
      <path d="M18 27c2-9 8-13 14-13s12 4 14 12c-6-1-12-4-15-8-2 5-7 8-13 9z" fill="#2d1b14" />
      {/* Glasses */}
      <circle cx="26.5" cy="31" r="4.2" fill="none" stroke="#3c3c3c" strokeWidth="1.6" />
      <circle cx="37.5" cy="31" r="4.2" fill="none" stroke="#3c3c3c" strokeWidth="1.6" />
      <path d="M30.7 31h2.6" stroke="#3c3c3c" strokeWidth="1.6" />
      {/* Eyes & smile */}
      <circle cx="26.5" cy="31" r="1.7" fill="#3c3c3c" />
      <circle cx="37.5" cy="31" r="1.7" fill="#3c3c3c" />
      <path d="M27.5 37.5c2.5 2.2 6.5 2.2 9 0" stroke="#3c3c3c" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  );
}

// Bo, the study coach: a portrait picture on a warm beige circle
function BoFace() {
  return (
    <>
      <circle cx="32" cy="32" r="32" fill="#eee9dc" />
      <image href={boPortrait} x="1.6" y="1.6" width="60.8" height="60.8" preserveAspectRatio="xMidYMid meet" />
    </>
  );
}

// Which drawing belongs to which speaker (name in lower case)
const CHARACTERS = {
  alex: AlexFace,
  sam: SamFace,
  bo: BoFace,
};

// Colors for speakers without a drawing
const FALLBACK_COLORS = ["#ff4b4b", "#ff9600", "#2b70c9", "#00cd9c", "#a560e8"];

// Colored circle with the first letter of the name. The same name always gets the same color
function FallbackFace({ name }) {
  const initial = (name?.trim()?.[0] ?? "?").toUpperCase();
  const colorIndex = [...(name ?? "")].reduce((sum, char) => sum + char.charCodeAt(0), 0) % FALLBACK_COLORS.length;
  return (
    <>
      <circle cx="32" cy="32" r="32" fill={FALLBACK_COLORS[colorIndex]} />
      <text
        x="32"
        y="42"
        textAnchor="middle"
        fontSize="28"
        fontWeight="800"
        fill="#ffffff"
        fontFamily="Nunito, system-ui, sans-serif"
      >
        {initial}
      </text>
    </>
  );
}

// Round avatar for a speaker, e.g. "Alex", "Sam" or "Bo". className adds extra CSS classes
export default function CharacterAvatar({ speaker, size = 48, className = "" }) {
  const Face = CHARACTERS[speaker?.toLowerCase()];
  // useId() can contain characters like ":" that break url(#...)
  const clipId = `avatar-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`shrink-0 rounded-full ${className}`}
      role="img"
      aria-label={speaker}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{Face ? <Face /> : <FallbackFace name={speaker} />}</g>
    </svg>
  );
}
