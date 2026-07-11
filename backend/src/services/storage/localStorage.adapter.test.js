import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { LocalStorageAdapter } from "./localStorage.adapter.js";

test("path traversal is rejected", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "audit-storage-"));
  const adapter = new LocalStorageAdapter(root);

  assert.throws(() => adapter.resolveStoragePath("../outside.pdf"), /storage key is invalid/);
  assert.throws(() => adapter.resolveStoragePath("folder\\..\\outside.pdf"), /storage key is invalid/);
  await fs.rm(root, { recursive: true, force: true });
});

test("deleting a document cannot delete a file outside the configured root", async () => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "audit-delete-"));
  const root = path.join(parent, "private");
  const outside = path.join(parent, "outside.pdf");
  await fs.mkdir(root);
  await fs.writeFile(outside, "must remain");
  const adapter = new LocalStorageAdapter(root);

  await assert.rejects(() => adapter.deleteFile("../outside.pdf"), /storage key is invalid/);
  assert.equal(await fs.readFile(outside, "utf8"), "must remain");
  await fs.rm(parent, { recursive: true, force: true });
});
