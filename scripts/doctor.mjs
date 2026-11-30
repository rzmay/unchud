import { access, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { RuntimeManager } from "../dist/node/packages/runtime/src/manager.js";

const configured =
  process.env.UNCHUD_DOCTOR_DATA ??
  join(homedir(), "Library/Application Support/unchud/local-runtime");
const exists = await access(configured).then(
  () => true,
  () => false,
);
const data = exists
  ? configured
  : await mkdtemp(join(tmpdir(), "unchud-doctor-"));
const manager = new RuntimeManager(
  data,
  "openclaw/workspace",
  "runtime-dist/openclaw",
);
try {
  console.log(
    JSON.stringify(
      { developmentNode: process.version, ...(await manager.inspect()) },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (!exists) await rm(data, { recursive: true, force: true });
}
