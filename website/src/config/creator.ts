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
}

const RELEASE_DOWNLOAD_BASE = `${CREATOR_CONFIG.githubRepo}/releases/latest/download`;

export const RELEASE_CONFIG = {
  version: '1.2.1',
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
} as const;

export function detectClientPlatform(): 'linux' | 'windows' {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'linux';
  }
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const hint = `${nav.userAgentData?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /win/i.test(hint) ? 'windows' : 'linux';
}
