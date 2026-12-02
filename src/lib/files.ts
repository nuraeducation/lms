import "server-only";
import path from "node:path";
import { mkdir, writeFile, unlink, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { prisma } from "@/lib/db";
import { appConfig } from "@/lib/config";
import { randomCode } from "@/lib/utils";

export const DOCUMENT_EXTENSIONS = [
  ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".odt", ".ods", ".odp",
  ".txt", ".csv", ".zip", ".rar", ".7z", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp3", ".mp4",
];
export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp"];

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".odt": "application/vnd.oasis.opendocument.text",
  ".ods": "application/vnd.oasis.opendocument.spreadsheet",
  ".odp": "application/vnd.oasis.opendocument.presentation",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".7z": "application/x-7z-compressed",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};

/** Tipe yang aman ditampilkan langsung di browser; selain itu diunduh sebagai lampiran. */
export const INLINE_MIME = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", "audio/mpeg", "video/mp4"]);

export class UploadError extends Error {}

function uploadRoot() {
  return path.resolve(appConfig.uploadDir);
}

export function isFilePresent(file: FormDataEntryValue | null): file is File {
  return typeof file === "object" && file !== null && "size" in file && file.size > 0;
}

export async function saveUpload(
  file: File,
  opts: { ownerId: string; isPublic?: boolean; allowed?: string[] },
) {
  const ext = path.extname(file.name).toLowerCase();
  const allowed = opts.allowed ?? DOCUMENT_EXTENSIONS;
  if (!allowed.includes(ext)) {
    throw new UploadError(`Tipe file ${ext || "(tanpa ekstensi)"} tidak diizinkan. Diizinkan: ${allowed.join(", ")}`);
  }
  const maxBytes = appConfig.maxUploadMb * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new UploadError(`Ukuran file melebihi batas ${appConfig.maxUploadMb} MB.`);
  }
  const now = new Date();
  const dir = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const storageKey = `${dir}/${Date.now().toString(36)}-${randomCode(12).toLowerCase()}${ext}`;
  const fullPath = path.join(uploadRoot(), storageKey);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, Buffer.from(await file.arrayBuffer()));

  const safeName = path.basename(file.name).replace(/[\r\n"]/g, "_").slice(0, 200) || `file${ext}`;
  return prisma.fileUpload.create({
    data: {
      ownerId: opts.ownerId,
      originalName: safeName,
      storageKey,
      mimeType: MIME_BY_EXT[ext] ?? "application/octet-stream",
      size: file.size,
      isPublic: opts.isPublic ?? false,
    },
  });
}

export function resolveStoragePath(storageKey: string): string {
  const root = uploadRoot();
  const full = path.resolve(root, storageKey);
  if (!full.startsWith(root + path.sep)) throw new Error("Path file tidak valid.");
  return full;
}

export async function openStoredFile(storageKey: string) {
  const full = resolveStoragePath(storageKey);
  const info = await stat(full);
  return { stream: createReadStream(full), size: info.size };
}

/** Hapus file fisik dan catatannya bila sudah tidak dipakai di mana pun. */
export async function deleteFileIfUnused(fileId: string | null | undefined) {
  if (!fileId) return;
  const file = await prisma.fileUpload.findUnique({
    where: { id: fileId },
    include: { _count: { select: { lessons: true, submissions: true } } },
  });
  if (!file || file._count.lessons > 0 || file._count.submissions > 0) return;
  if (file.isPublic) {
    const usedAsThumb = await prisma.course.count({ where: { thumbnailUrl: `/api/files/${file.id}` } });
    if (usedAsThumb > 0) return;
  }
  await prisma.fileUpload.delete({ where: { id: file.id } });
  try {
    await unlink(resolveStoragePath(file.storageKey));
  } catch {
    // file fisik mungkin sudah tidak ada
  }
}
