import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { File, FileMode } from "expo-file-system";

const DEFAULT_CHUNK_BYTES = 1024 * 1024;
const READ_ONLY_MODE = "r" as FileMode;

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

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
 * Compute SHA-256 of a potentially multi-gigabyte Expo File without freezing the JS thread.
 * Prefers native background `file.digest("SHA-256")` when available, falling back to yielding async 1 MiB reads.
 */
export async function computeFileSha256Streaming(
  file: File,
  chunkBytes = DEFAULT_CHUNK_BYTES,
  onProgress?: (bytesHashed: number, totalBytes: number) => void,
): Promise<string> {
  const totalBytes = typeof file.size === "number" && file.size > 0 ? file.size : 0;

  if (typeof (file as { digest?: unknown }).digest === "function") {
    try {
      const nativeDigest = await file.digest("SHA-256");
      if (nativeDigest && /^[a-f0-9]{64}$/i.test(nativeDigest)) {
        if (totalBytes > 0) onProgress?.(totalBytes, totalBytes);
        return nativeDigest.toLowerCase();
      }
    } catch {
      // Fall back to chunked streaming read below (e.g., certain SAF URIs or mocks).
    }
  }

  const handle = file.open(READ_ONLY_MODE);
  const hasher = sha256.create();
  let bytesHashed = 0;
  try {
    const knownSize = handle.size ?? totalBytes;
    while (true) {
      const chunk = await handle.readBytes(chunkBytes);
      if (!chunk || chunk.byteLength === 0) break;
      hasher.update(chunk);
      bytesHashed += chunk.byteLength;
      onProgress?.(bytesHashed, knownSize);
      if (knownSize > 0 && bytesHashed >= knownSize) break;
      await yieldToEventLoop();
    }
    return bytesToHex(hasher.digest());
  } finally {
    handle.close();
  }
}
