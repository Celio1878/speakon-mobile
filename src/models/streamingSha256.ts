import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { File } from "expo-file-system";

const DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024;

/**
 * Pure constant-memory SHA-256 over any iterable or async iterable of byte chunks.
 */
export async function hashByteChunks(
  chunks: Iterable<Uint8Array> | AsyncIterable<Uint8Array>,
): Promise<string> {
  const hasher = sha256.create();
  for await (const chunk of chunks) {
    if (chunk.byteLength > 0) {
      hasher.update(chunk);
    }
  }
  return bytesToHex(hasher.digest());
}

/**
 * Compute SHA-256 of a potentially multi-gigabyte Expo File in 4 MiB chunks
 * without loading the file into the JS heap.
 */
export async function computeFileSha256Streaming(
  file: File,
  chunkBytes = DEFAULT_CHUNK_BYTES,
): Promise<string> {
  const handle = file.open();
  const hasher = sha256.create();
  try {
    while (true) {
      const chunk = handle.readBytes(chunkBytes);
      if (!chunk || chunk.byteLength === 0) break;
      hasher.update(chunk);
    }
    return bytesToHex(hasher.digest());
  } finally {
    handle.close();
  }
}
