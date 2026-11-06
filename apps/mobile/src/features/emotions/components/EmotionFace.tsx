import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { emotionCode } from '@/features/emotions/model/emotion-presentation';
import faces from '../../../../../../packages/emotion-faces/faces.json';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduced(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  return reduced;
}

/** Uses exactly the same two SVG facial poses as web: no animated whole-card motion. */
function AnimatedEmotionFace({ code, selected = false, color, size = 48 }: { code: string; selected?: boolean; color: string; size?: number }) {
  const face = faces[code as keyof typeof faces] ?? faces.TRANQUILITY;
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    setPhase(0);
    if (!selected || reduced) return;
    let frameId = 0;
    let start: number | null = null;
    const frame = (timestamp: number) => {
      start ??= timestamp;
      const progress = Math.min((timestamp - start) / 2000, 1);
      setPhase(progress);
      if (progress < 1) frameId = requestAnimationFrame(frame);
    };
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [code, selected, reduced]);

  // Ease to the expression and back. Brows and mouth use alternate *paths*;
  // eyes also perform one brief blink. All values return to their resting pose.
  const blend = selected && !reduced ? Math.sin(phase * Math.PI) ** 2 : 0;
  const blink = selected && !reduced && phase > 0.26 && phase < 0.40
    ? 1 - 0.82 * Math.sin(((phase - 0.26) / 0.14) * Math.PI) : 1;
  return (
    <Svg width={size} height={size} viewBox="0 0 56 56" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" accessible={false} importantForAccessibility="no-hide-descendants">
      <Circle cx={28} cy={28} r={22} strokeWidth={1.35} />
      <G transform={`translate(0 ${-0.8 * blend})`}>
        <Path d={face.brows} opacity={1 - blend} />
        <Path d={face.animated.brows} opacity={blend} />
      </G>
      <G transform={`translate(0 25) scale(1 ${blink}) translate(0 -25)`}>
        <Path d={face.eyes} opacity={1 - blend} />
        <Path d={face.animated.eyes} opacity={blend} />
      </G>
      <G>
        <Path d={face.mouth} opacity={1 - blend} />
        <Path d={face.animated.mouth} opacity={blend} />
      </G>
      {face.detail ? <Path d={face.detail} opacity={0.65} /> : null}
    </Svg>
  );
}


/** Static list items never subscribe to accessibility events or start animation frames. */
export function EmotionFace(props: {
  code: string;
  selected?: boolean;
  color: string;
  size?: number;
}) {
  const code = emotionCode(props.code);

  if (props.selected) {
    return <AnimatedEmotionFace {...props} code={code} />;
  }

  const face = faces[code as keyof typeof faces] ?? faces.TRANQUILITY;

  return (
    <Svg
      width={props.size ?? 48}
      height={props.size ?? 48}
      viewBox="0 0 56 56"
      fill="none"
      stroke={props.color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={28} cy={28} r={22} strokeWidth={1.35} />
      <Path d={face.brows} />
      <Path d={face.eyes} />
      <Path d={face.mouth} />
      {face.detail ? (
        <Path d={face.detail} opacity={0.65} />
      ) : null}
    </Svg>
  );
}
