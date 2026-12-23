import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'mic'
  | 'pen'
  | 'camera'
  | 'video'
  | 'pin'
  | 'wave'
  | 'chevronRight'
  | 'chevronLeft'
  | 'play'
  | 'pause'
  | 'stop'
  | 'cloud'
  | 'close'
  | 'settings'
  | 'bell';

interface Props {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

/** Simple line icons. */
export function Icon({ name, size = 18, color = '#F3F1EC', strokeWidth = 1.8 }: Props) {
  const common = {
    fill: 'none',
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {name === 'mic' && (
        <>
          <Rect x={9} y={3} width={6} height={11} rx={3} {...common} />
          <Path d="M5 11a7 7 0 0 0 14 0" {...common} />
          <Path d="M12 18v3" {...common} />
        </>
      )}
      {name === 'pen' && <Path d="M4 20h4L19 9l-4-4L4 16z" {...common} />}
      {name === 'camera' && (
        <>
          <Path d="M4 8h3l2-3h6l2 3h3v11H4z" {...common} />
          <Circle cx={12} cy={13} r={3.5} {...common} />
        </>
      )}
      {name === 'video' && (
        <>
          <Rect x={3} y={6} width={13} height={12} rx={2} {...common} />
          <Path d="M16 10l5-3v10l-5-3z" {...common} />
        </>
      )}
      {name === 'pin' && (
        <>
          <Path d="M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21z" {...common} />
          <Circle cx={12} cy={9.5} r={2.5} {...common} />
        </>
      )}
      {name === 'wave' && <Path d="M4 12h2M8 8v8M12 5v14M16 9v6M20 11v2" {...common} />}
      {name === 'chevronRight' && <Path d="M9 6l6 6-6 6" {...common} />}
      {name === 'chevronLeft' && <Path d="M15 6l-6 6 6 6" {...common} />}
      {name === 'play' && <Path d="M8 5v14l11-7z" fill={color} stroke="none" />}
      {name === 'pause' && <Path d="M7 5h3v14H7zM14 5h3v14h-3z" fill={color} stroke="none" />}
      {name === 'stop' && <Rect x={6} y={6} width={12} height={12} rx={2} fill={color} stroke="none" />}
      {name === 'cloud' && <Path d="M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z" {...common} />}
      {name === 'close' && <Path d="M6 6l12 12M18 6L6 18" {...common} />}
      {name === 'settings' && (
        <>
          <Circle cx={12} cy={12} r={3} {...common} />
          <Path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" {...common} />
        </>
      )}
      {name === 'bell' && <Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" {...common} />}
    </Svg>
  );
}
