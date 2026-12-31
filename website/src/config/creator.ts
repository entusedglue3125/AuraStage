export interface CreatorConfig {
  name: string;
  role: string;
  bio: string;
  githubRepo: string;
  githubProfile: string;
  gmail: string;
  portfolioUrl: string;
  instagramUrl: string;
  instagramHandle: string;
  linkedinUrl: string;
}

export const CREATOR_CONFIG: CreatorConfig = {
  name: 'Chakradhar Peela',
  role: 'Robotics Engineer · AI/ML Developer · Hardware & Systems Builder',
  bio: 'Designing low-latency desktop graphics software, autonomous robotics simulations, FreeCAD hardware mechanisms, and agentic systems across Rust, Python, C++, and TypeScript.',
  githubRepo: 'https://github.com/entusedglue3125/AuraStage',
  githubProfile: 'https://github.com/entusedglue3125',
  gmail: 'peelachakradhar9116@gmail.com',
  portfolioUrl: 'https://chakradhar-portfolio-hazel.vercel.app/',
  instagramUrl: 'https://www.instagram.com/chakradharpeela/',
  instagramHandle: '@chakradharpeela',
  linkedinUrl: 'https://www.linkedin.com/in/chakradhar-peela-231b64218/',
};

export interface ReleaseArtifact {
  label: string;
  filename: string;
  size: string;
  url: string;
  pending?: boolean;
  note?: string;
}

export interface ReleaseLogEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  latest?: boolean;
  platforms: string[];
  sections: {
    label: 'Added' | 'Fixed' | 'Changed';
    items: string[];
  }[];
}

const RELEASE_VERSION = '1.5.1';
const RELEASE_DOWNLOAD_BASE = `${CREATOR_CONFIG.githubRepo}/releases/latest/download`;

export const RECENT_UPDATES: ReleaseLogEntry[] = [
  {
    version: '1.5.1',
    date: 'Dec 31, 2026',
    title: 'macOS QA Polish, Idle CPU & TCC Signing',
    summary:
      'Fixes every macOS Apple Silicon visual, fullscreen, idle CPU, and ad-hoc signing issue found in live QA testing.',
    latest: true,
    platforms: ['macOS 13+ arm64', 'Windows 10/11', 'Linux x86_64'],
    sections: [
      {
        label: 'Fixed',
        items: [
          'Lowered macOS desktop lyrics above normal apps without covering TCC permission alerts or focused Verse Studio popovers.',
          'Deferred StandBy hide() to leave-full-screen on macOS so exiting StandBy closes cleanly.',
          'Removed global Chromium throttling flags and paused idle/hidden Studio preview animation loops to cut background CPU.',
          'Added ad-hoc codesign binding com.verse.aurastage and entitlements for unsigned macOS DMG builds.',
          'Set native "Verse" macOS menu labels, automatic dark ink on Pure White backgrounds, syncOffsetMs daemon mapping, local weather bounds checks, and 0600 permissions on motion_settings.json.',
        ],
      },
      {
        label: 'Changed',
        items: [
          'Wired deduplicated listening diary recording in aurastaged and fixed Rust 1.101 macOS clippy lints.',
          'Updated in-app updater metadata (latest.json macos_dmg) and added this Recent Updates tab inside the guide.',
        ],
      },
    ],
  },
  {
    version: '1.5.0',
    date: 'Dec 31, 2026',
    title: 'macOS Port, AI Karaoke & YouTube Sync',
    summary:
      'Major cross-platform milestone introducing Apple Silicon macOS support, Linux PipeWire AI Karaoke, and MV3 YouTube caption sync.',
    platforms: ['macOS 13+ arm64', 'Windows 10/11', 'Linux x86_64'],
    sections: [
      {
        label: 'Added',
        items: [
          'macOS Apple Silicon DMG with ScreenCaptureKit audio loopback, osascript Apple Music/Spotify control, and afplay feedback.',
          'Linux PipeWire AI Karaoke vocal removal (ONNX CPU default + optional CUDA GPU profile) with latency compensation.',
          'Chromium & Firefox MV3 companion extension for YouTube / YouTube Music word-level caption sync over a loopback-paired bridge.',
          'React.memo render optimization across all 12 kinetic lyric modes and GPU-only transform animations.',
        ],
      },
      {
        label: 'Fixed',
        items: [
          'Hardened extension loopback URL & message origin checks and unified Linux/Windows/macOS release publishing on Node 22.',
        ],
      },
    ],
  },
  {
    version: '1.4.0',
    date: 'Dec 30, 2026',
    title: '17-Tool Dynamic Island & Sync Calibration',
    summary:
      'Expanded the Dynamic Island / Notch Hub to 17 built-in tools with privacy indicators and persistent global audio sync calibration.',
    platforms: ['Linux x86_64', 'Windows 10/11'],
    sections: [
      {
        label: 'Added',
        items: [
          '560×400 Notch Hub with Timer, Todos, Notes, Clipboard, File Shelf, AI Ask, Convert, Weather, System, Discord, Trading, AI Usage, and Encrypted Vault.',
          'Live mic/camera/screen privacy dots, Presentation Mode masking, and global audioLatencyMs sync calibration.',
        ],
      },
      {
        label: 'Fixed',
        items: [
          'Smoothed notch spring expand/collapse regions and preserved the Windows Ctrl+Alt+Space hotkey during overlay drags.',
        ],
      },
    ],
  },
  {
    version: '1.3.0',
    date: 'Dec 28, 2026',
    title: 'Glyphs Mode & WebGL Liquid Glass',
    summary:
      'Introduced the 12th kinetic lyric engine, optical Snell’s-law Liquid Glass shaders, and Lumn Edge Glow notch wraparound.',
    platforms: ['Linux x86_64', 'Windows 10/11'],
    sections: [
      {
        label: 'Added',
        items: [
          'Glyphs kinetic lyric mode with semantic inline pictograms and unified SDF concave notch shoulders.',
          'Lumn Edge Glow wraparound rendering around the top Dynamic Island notch.',
        ],
      },
      {
        label: 'Fixed',
        items: [
          'Expanded Rust LyricsStyle enum to all 13 valid styles and hardened Linux/Windows in-app updater scripts.',
        ],
      },
    ],
  },
];

export const RELEASE_CONFIG = {
  version: RELEASE_VERSION,
  windowsExe: {
    label: 'Download Setup (.exe)',
    filename: 'AuraStage-Setup-x64.exe',
    size: '84.1 MB',
    url: `${RELEASE_DOWNLOAD_BASE}/AuraStage-Setup-x64.exe`,
  } satisfies ReleaseArtifact,
  windowsPortable: {
    label: 'Portable (.zip)',
    filename: 'AuraStage-Portable-x64.zip',
    size: '122.5 MB',
    url: `${RELEASE_DOWNLOAD_BASE}/AuraStage-Portable-x64.zip`,
  } satisfies ReleaseArtifact,
  linuxTarball: {
    label: 'Download (.tar.xz)',
    filename: 'Verse-Linux-x86_64.tar.xz',
    size: '3.7 MB',
    url: `${RELEASE_DOWNLOAD_BASE}/Verse-Linux-x86_64.tar.xz`,
  } satisfies ReleaseArtifact,
  macosDmg: {
    label: 'Download (.dmg)',
    filename: `Verse-${RELEASE_VERSION}-mac-arm64.dmg`,
    size: 'Apple Silicon · Ad-hoc',
    url: `${CREATOR_CONFIG.githubRepo}/releases/download/v${RELEASE_VERSION}/Verse-${RELEASE_VERSION}-mac-arm64.dmg`,
    note: 'Apple Silicon (arm64), macOS 13+, ad-hoc signed DMG (no Apple Developer ID). First launch may require Gatekeeper approval or xattr -cr. In-app updater detects new macOS DMGs (auto-install is Windows-only).',
  } satisfies ReleaseArtifact,
} as const;

export function detectClientPlatform(): 'linux' | 'windows' | 'macos' {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'linux';
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const hint = `${nav.userAgentData?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  if (/win/i.test(hint)) return 'windows';
  if (!/iphone|ipad|ipod/i.test(hint) && /mac/i.test(hint)) return 'macos';
  return 'linux';
}
