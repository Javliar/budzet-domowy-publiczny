import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { ProfileDto, ProfileListDto } from '@shared/types/dto';
import { readRecoverableJson, writeRecoverableJson } from '../persistence/atomicFile';

type ProfileRecord = {
  id: string;
  name: string;
  dbPath: string;
  backupDir: string;
  createdAt: string;
  lastUsedAt: string | null;
};

type ProfileManifest = {
  v: 1;
  activeProfileId: string;
  profiles: ProfileRecord[];
};

export type ActiveProfileRuntime = ProfileRecord;

const DEFAULT_PROFILE_ID = 'default';
const SETUP_PROFILE_ID = '__setup__';
const MANIFEST_FILE = 'profiles.json';

export class ProfileManager {
  constructor(private readonly userData: string) {}

  activeProfile(): ActiveProfileRuntime {
    const manifest = this.readOrCreateManifest();
    const profile = manifest.profiles.find((item) => item.id === manifest.activeProfileId) ?? manifest.profiles[0];
    if (!profile) throw new Error('Brak profilu aplikacji');
    this.ensureProfileDirs(profile);
    return profile;
  }

  listProfiles(): ProfileListDto {
    const manifest = this.readOrCreateManifest();
    return {
      activeProfileId: manifest.activeProfileId === SETUP_PROFILE_ID ? '' : manifest.activeProfileId,
      profiles: manifest.profiles.filter((profile) => profile.id !== SETUP_PROFILE_ID).map((profile) => this.toDto(profile, manifest.activeProfileId))
    };
  }

  createProfile(name: string): ProfileDto {
    const manifest = this.readOrCreateManifest();
    const normalizedName = name.trim();
    if (!normalizedName) throw new Error('Nazwa profilu nie może być pusta');
    this.assertNameFree(normalizedName, manifest);
    const now = new Date().toISOString();
    const id = this.uniqueProfileId(normalizedName, manifest);
    const setupProfile = manifest.profiles.length === 1 && manifest.profiles[0]?.id === SETUP_PROFILE_ID ? manifest.profiles[0] : null;
    if (setupProfile) {
      setupProfile.id = id;
      setupProfile.name = normalizedName;
      setupProfile.lastUsedAt = now;
      manifest.activeProfileId = id;
      this.writeManifest(manifest);
      return this.toDto(setupProfile, id);
    }
    const profile: ProfileRecord = {
      id,
      name: normalizedName,
      dbPath: join(this.userData, 'profiles', id, 'twoj-budzet.db'),
      backupDir: join(this.userData, 'profiles', id, 'backups'),
      createdAt: now,
      lastUsedAt: null
    };
    this.ensureProfileDirs(profile);
    manifest.profiles.push(profile);
    this.writeManifest(manifest);
    return this.toDto(profile, manifest.activeProfileId);
  }

  switchProfile(id: string): ProfileListDto {
    const manifest = this.readOrCreateManifest();
    const profile = manifest.profiles.find((item) => item.id === id);
    if (!profile) throw new Error('Nie znaleziono profilu');
    profile.lastUsedAt = new Date().toISOString();
    manifest.activeProfileId = id;
    this.ensureProfileDirs(profile);
    this.writeManifest(manifest);
    return this.listProfiles();
  }

  renameProfile(id: string, name: string): ProfileListDto {
    const manifest = this.readOrCreateManifest();
    const profile = manifest.profiles.find((item) => item.id === id);
    if (!profile) throw new Error('Nie znaleziono profilu');
    const normalizedName = name.trim();
    if (!normalizedName) throw new Error('Nazwa profilu nie może być pusta');
    this.assertNameFree(normalizedName, manifest, id);
    profile.name = normalizedName;
    this.writeManifest(manifest);
    return this.listProfiles();
  }

  deleteProfile(id: string): ProfileListDto {
    const manifest = this.readOrCreateManifest();
    if (id === DEFAULT_PROFILE_ID) throw new Error('Nie można usunąć profilu domyślnego');
    if (manifest.activeProfileId === id) throw new Error('Nie można usunąć aktywnego profilu');
    const profile = manifest.profiles.find((item) => item.id === id);
    if (!profile) throw new Error('Nie znaleziono profilu');
    manifest.profiles = manifest.profiles.filter((item) => item.id !== id);
    this.writeManifest(manifest);
    const profilesRoot = resolve(this.userData, 'profiles');
    const expectedProfileDir = resolve(profilesRoot, profile.id);
    const actualProfileDir = resolve(dirname(profile.dbPath));
    const relativeProfileDir = relative(profilesRoot, expectedProfileDir);
    const isDirectChild = relativeProfileDir.length > 0
      && !isAbsolute(relativeProfileDir)
      && relativeProfileDir !== '..'
      && !relativeProfileDir.startsWith(`..${sep}`)
      && !relativeProfileDir.includes(sep);
    if (isDirectChild && samePath(actualProfileDir, expectedProfileDir)) {
      rmSync(actualProfileDir, { recursive: true, force: true });
    }
    return this.listProfiles();
  }

  updateActiveProfileDatabasePath(dbPath: string): ActiveProfileRuntime {
    const manifest = this.readOrCreateManifest();
    const profile = manifest.profiles.find((item) => item.id === manifest.activeProfileId);
    if (!profile) throw new Error('Brak aktywnego profilu');
    profile.dbPath = dbPath;
    profile.lastUsedAt = new Date().toISOString();
    this.ensureProfileDirs(profile);
    this.writeManifest(manifest);
    return profile;
  }

  private readOrCreateManifest(): ProfileManifest {
    const file = this.manifestPath();
    const saved = readRecoverableJson(file, isProfileManifest);
    if (saved) return saved;
    const manifest: ProfileManifest = {
      v: 1,
      activeProfileId: SETUP_PROFILE_ID,
      profiles: [{
        id: SETUP_PROFILE_ID,
        name: '',
        dbPath: join(this.userData, 'twoj-budzet.db'),
        backupDir: join(this.userData, 'backups'),
        createdAt: new Date().toISOString(),
        lastUsedAt: null
      }]
    };
    this.writeManifest(manifest);
    return manifest;
  }

  private writeManifest(manifest: ProfileManifest): void {
    const file = this.manifestPath();
    mkdirSync(join(this.userData, 'profiles'), { recursive: true });
    writeRecoverableJson(file, manifest, isProfileManifest);
  }

  private manifestPath(): string {
    return join(this.userData, 'profiles', MANIFEST_FILE);
  }

  private assertNameFree(name: string, manifest: ProfileManifest, ownId?: string): void {
    const wanted = name.toLocaleLowerCase('pl-PL');
    if (manifest.profiles.some((item) => item.id !== ownId && item.name.toLocaleLowerCase('pl-PL') === wanted)) {
      throw new Error('Profil o tej nazwie już istnieje');
    }
  }

  private ensureProfileDirs(profile: ProfileRecord): void {
    mkdirSync(profile.backupDir, { recursive: true });
    mkdirSync(dirname(profile.dbPath), { recursive: true });
  }

  private uniqueProfileId(name: string, manifest: ProfileManifest): string {
    const base = slug(name) || 'profil';
    let id = `${base}-${randomBytes(3).toString('hex')}`;
    while (manifest.profiles.some((profile) => profile.id === id)) {
      id = `${base}-${randomBytes(3).toString('hex')}`;
    }
    return id;
  }

  private toDto(profile: ProfileRecord, activeProfileId: string): ProfileDto {
    return {
      id: profile.id,
      name: profile.name,
      isActive: profile.id === activeProfileId,
      dbFileName: basename(profile.dbPath),
      dbPath: profile.dbPath,
      createdAt: profile.createdAt,
      lastUsedAt: profile.lastUsedAt
    };
  }
}

function isProfileManifest(value: unknown): value is ProfileManifest {
  if (!value || typeof value !== 'object') return false;
  const m = value as ProfileManifest;
  return m.v === 1 && typeof m.activeProfileId === 'string' && Array.isArray(m.profiles) && m.profiles.length > 0
    && m.profiles.every(p => p && typeof p.id === 'string' && typeof p.name === 'string'
      && typeof p.dbPath === 'string' && isAbsolute(p.dbPath) && typeof p.backupDir === 'string' && isAbsolute(p.backupDir)
      && typeof p.createdAt === 'string' && (p.lastUsedAt === null || typeof p.lastUsedAt === 'string'))
    && new Set(m.profiles.map(p => p.id)).size === m.profiles.length
    && m.profiles.some(p => p.id === m.activeProfileId);
}

function samePath(left: string, right: string): boolean {
  const normalizedLeft = resolve(left);
  const normalizedRight = resolve(right);
  return process.platform === 'win32'
    ? normalizedLeft.toLocaleLowerCase('en-US') === normalizedRight.toLocaleLowerCase('en-US')
    : normalizedLeft === normalizedRight;
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}
