import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { safeStorage } from 'electron';
import argon2 from 'argon2';
import { atomicWriteFile } from '../persistence/atomicFile';

/**
 * KeyManager — dostarcza haslo (passphrase) do odszyfrowania bazy SQLite.
 *
 * Tryby:
 *  - 'os' (domyslny): losowy klucz 32B zaszyfrowany przez Electron safeStorage (DPAPI na Windows),
 *    powiązany z kontem użytkownika OS. Brak logowania, brak hasła.
 *  - 'password' (opcjonalny): losowy klucz 32B owiniety AES-256-GCM kluczem wyprowadzonym z hasla
 *    uzytkownika przez Argon2id. Samo haslo nie jest nigdzie zapisywane.
 *
 * W obu trybach faktyczny klucz bazy NIGDY nie jest przechowywany w postaci jawnej.
 */

export type KeyMode = 'os' | 'password';

const KEY_BYTES = 32;
const OS_KEY_FILE = 'twoj-budzet.key'; // zaszyfrowany safeStorage
const PW_KEY_FILE = 'twoj-budzet.pwkey.json'; // owiniety haslem

const ARGON_OPTS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 2 ** 16, // 64 MB
  timeCost: 3,
  parallelism: 1,
  hashLength: KEY_BYTES
};

export class KeyManager {
  constructor(private readonly userDataDir: string) {}

  /** Tryb 'os': zwraca passphrase do PRAGMA key; tworzy klucz przy pierwszym uruchomieniu. */
  async getOrCreateOsKey(): Promise<string> {
    const file = join(this.userDataDir, OS_KEY_FILE);

    // Awaryjnie (dev na srodowisku bez DPAPI) pozwalamy nadpisac klucz zmienna srodowiskowa.
    if (!safeStorage.isEncryptionAvailable()) {
      const envKey = process.env.TWOJ_BUDZET_DB_KEY;
      if (envKey && envKey.length >= 16) return envKey;
      throw new Error('System nie udostępnił bezpiecznego magazynu kluczy, więc nie można otworzyć zaszyfrowanej bazy. Uruchom program na swoim koncie użytkownika. Przy pracy nad kodem poza Windows ustaw zmienną TWOJ_BUDZET_DB_KEY (co najmniej 16 znaków).');
    }

    if (existsSync(file)) {
      const encrypted = readFileSync(file);
      return safeStorage.decryptString(encrypted);
    }

    const passphrase = randomBytes(KEY_BYTES).toString('hex');
    const encrypted = safeStorage.encryptString(passphrase);
    ensureDir(file);
    atomicWriteFile(file, encrypted);
    return passphrase;
  }

  async saveOsKey(passphrase: string): Promise<void> {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('System nie udostępnił bezpiecznego magazynu kluczy, więc nie można zapisać klucza bazy na tym komputerze.');
    }
    const file = join(this.userDataDir, OS_KEY_FILE);
    const encrypted = safeStorage.encryptString(passphrase);
    ensureDir(file);
    atomicWriteFile(file, encrypted);
  }

  /**
   * Szuka klucza DPAPI obok wskazanej bazy i w kilku katalogach nadrzędnych.
   * Używane przy podłączaniu bazy pochodzącej z wcześniejszej instalacji.
   * Metoda tylko odczytuje klucz — zapis następuje dopiero po poprawnym otwarciu bazy.
   */
  findOsKeyForDatabase(dbPath: string): string | null {
    if (!safeStorage.isEncryptionAvailable()) return null;
    let directory = dirname(dbPath);
    for (let depth = 0; depth < 6; depth++) {
      const file = join(directory, OS_KEY_FILE);
      if (existsSync(file)) {
        try {
          return safeStorage.decryptString(readFileSync(file));
        } catch {
          // To może być klucz innego użytkownika Windows; szukamy dalej.
        }
      }
      const parent = dirname(directory);
      if (parent === directory) break;
      directory = parent;
    }
    return null;
  }

  /** Czy istnieje juz owiniety haslem klucz (tryb 'password' zainicjowany). */
  hasPasswordKey(): boolean {
    return existsSync(join(this.userDataDir, PW_KEY_FILE));
  }

  /** Inicjuje tryb 'password': generuje klucz bazy i owija go haslem. Zwraca passphrase bazy. */
  async initPasswordKey(password: string): Promise<string> {
    const dbPassphrase = randomBytes(KEY_BYTES).toString('hex');
    const salt = randomBytes(16);
    const kek = await deriveKek(password, salt);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', kek, iv);
    const ciphertext = Buffer.concat([cipher.update(dbPassphrase, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const payload = {
      v: 1,
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
      ciphertext: ciphertext.toString('base64')
    };
    const file = join(this.userDataDir, PW_KEY_FILE);
    ensureDir(file);
    atomicWriteFile(file, JSON.stringify(payload, null, 2));
    return dbPassphrase;
  }

  /** Tryb 'password': weryfikuje haslo i zwraca passphrase bazy (lub rzuca przy zlym hasle). */
  async unlockWithPassword(password: string): Promise<string> {
    const file = join(this.userDataDir, PW_KEY_FILE);
    if (!existsSync(file)) throw new Error('Brak klucza chronionego hasłem.');
    const payload = JSON.parse(readFileSync(file, 'utf8')) as {
      salt: string;
      iv: string;
      authTag: string;
      ciphertext: string;
    };
    const salt = Buffer.from(payload.salt, 'base64');
    const kek = await deriveKek(password, salt);
    const decipher = createDecipheriv('aes-256-gcm', kek, Buffer.from(payload.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, 'base64')),
      decipher.final()
    ]);
    return plaintext.toString('utf8');
  }
}

async function deriveKek(password: string, salt: Buffer): Promise<Buffer> {
  // argon2.hash z raw=true zwraca surowy klucz 32B (KEK).
  return (await argon2.hash(password, { ...ARGON_OPTS, salt, raw: true })) as unknown as Buffer;
}

function ensureDir(filePath: string): void {
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}
