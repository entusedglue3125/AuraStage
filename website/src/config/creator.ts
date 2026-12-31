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

const RELEASE_VERSION = '1.5.0';
const RELEASE_DOWNLOAD_BASE = `${CREATOR_CONFIG.githubRepo}/releases/latest/download`;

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
    size: 'Apple Silicon · Unsigned',
    url: `${CREATOR_CONFIG.githubRepo}/releases/download/v${RELEASE_VERSION}/Verse-${RELEASE_VERSION}-mac-arm64.dmg`,
    note: 'Apple Silicon (arm64), macOS 13+, unsigned DMG. First launch requires Gatekeeper approval or xattr -cr. Auto-update is Windows-only.',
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
