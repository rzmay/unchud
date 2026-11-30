import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { safeStorage } from "electron";
import {
  googleGrant,
  type GoogleKind,
  type GoogleVault,
} from "../../../packages/career/src/integrations/google.js";

export class KeychainVault implements GoogleVault {
  constructor(readonly root: string) {}
  private canEncrypt() {
    return (
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" ||
        safeStorage.getSelectedStorageBackend() !== "basic_text")
    );
  }
  private path(kind: GoogleKind) {
    return join(this.root, `google-${kind}.secure`);
  }

  async get(kind: GoogleKind) {
    try {
      const encrypted = await readFile(this.path(kind));
      if (!this.canEncrypt())
        throw new Error("Unlock your system keyring to use this connection.");
      return googleGrant.parse(
        JSON.parse(safeStorage.decryptString(encrypted)),
      );
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return null;
      throw new Error(
        "The saved Google connection could not be read. Unlock your system keyring or reconnect.",
      );
    }
  }

  async put(kind: GoogleKind, grant: Parameters<GoogleVault["put"]>[1]) {
    if (!this.canEncrypt())
      throw new Error(
        "A secure system keyring is required to save OAuth credentials.",
      );
    const path = this.path(kind);
    const temporary = path + "." + randomUUID() + ".tmp";
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    try {
      const encrypted = safeStorage.encryptString(
        JSON.stringify(googleGrant.parse(grant)),
      );
      await writeFile(temporary, encrypted, { mode: 0o600, flag: "wx" });
      await rename(temporary, path);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async remove(kind: GoogleKind) {
    await rm(this.path(kind), { force: true });
  }
}
