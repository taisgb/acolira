import faces from '../../../../../../packages/emotion-faces/faces.json';

/** Two distinct face poses. The selected face transitions its eyes, brows and mouth once. */
export function EmotionFace({ code, selected = false, size = 48 }: { code: string; selected?: boolean; size?: number }) {
  const face = faces[code as keyof typeof faces] ?? faces.TRANQUILITY;
  return (
    <svg viewBox="0 0 56 56" width={size} height={size} className={selected ? 'emotion-face is-selected' : 'emotion-face'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="28" cy="28" r="22" strokeWidth="1.35" />
      <g className="face-brows">
        <path className="face-rest" d={face.brows} />
        <path className="face-active" d={face.animated.brows} />
      </g>
      <g className="face-eyes">
        <path className="face-rest" d={face.eyes} />
        <path className="face-active" d={face.animated.eyes} />
      </g>
      <g className="face-mouth">
        <path className="face-rest" d={face.mouth} />
        <path className="face-active" d={face.animated.mouth} />
      </g>
      {face.detail && <path d={face.detail} opacity=".65" />}
    </svg>
  );
}
