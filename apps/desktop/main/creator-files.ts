import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { basename, extname } from "node:path";
import { z } from "zod";
import { googleClient } from "../../../packages/career/src/integrations/google.js";

export async function readLocalFile(path: string, max: number) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.size < 1 || stats.size > max)
      throw new Error("Choose a regular file within the size limit.");
    const bytes = Buffer.alloc(stats.size + 1);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== stats.size)
      throw new Error("The file changed during import. Try again.");
    return bytes.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

export async function readOAuthClient(path: string) {
  try {
    const raw: unknown = JSON.parse(
      (await readLocalFile(path, 24_000)).toString("utf8"),
    );
    const client = z
      .object({
        installed: z.object({
          client_id: z.string(),
          client_secret: z.string(),
        }),
      })
      .parse(raw).installed;
    return googleClient.parse({
      id: client.client_id,
      secret: client.client_secret,
    });
  } catch {
    throw new Error("Choose a Google OAuth client JSON for a Desktop app.");
  }
}

export async function readCareerMedia(path: string, picture: boolean) {
  const data = await readLocalFile(path, 6_000_000);
  const extension = extname(path).toLowerCase();
  const kind =
    extension === ".png" &&
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? "image/png"
      : [".jpg", ".jpeg"].includes(extension) &&
          data[0] === 255 &&
          data[1] === 216
        ? "image/jpeg"
        : !picture &&
            extension === ".pdf" &&
            data.subarray(0, 5).toString("ascii") === "%PDF-"
          ? "application/pdf"
          : !picture && extension === ".txt" && !data.includes(0)
            ? "text/plain"
            : null;
  if (!kind)
    throw new Error(
      "Choose a valid PNG or JPEG, or a PDF or text file for portfolio documents.",
    );
  return { name: basename(path), kind, data };
}
