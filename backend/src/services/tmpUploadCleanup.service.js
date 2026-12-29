import fs from 'fs/promises';
import path from 'path';
import { TMP_UPLOAD_DIR } from '../middlewares/upload.js';

/**
 * Safety net for uploads/tmp: a request that was cut off mid-upload, or a crash between "saved by
 * multer" and "sent to Cloudinary", can leave a temp file behind. Every normal path already deletes
 * its own file; this only removes files nobody has touched for a while.
 *
 * - Looks only at plain files directly inside uploads/tmp (never sub-folders, never other folders;
 *   uploads/delivery-docs is not touched).
 * - A file is removed only when it has not changed for MAX_AGE (default 60 minutes, never less than
 *   15), so an upload that is still being written or processed is left alone.
 * - Runs in production by default; elsewhere only when UPLOAD_TMP_CLEANUP=on, so a developer's local
 *   folder is not emptied on start. UPLOAD_TMP_CLEANUP=off turns it off everywhere.
 *
 * UPLOAD_TMP_CLEANUP            on | off
 * UPLOAD_TMP_MAX_AGE_MINUTES    default 60
 * UPLOAD_TMP_CLEANUP_INTERVAL_MINUTES  default 30
 */

const MIN_AGE_MINUTES = 15;
const minutes = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const isTmpCleanupEnabled = () => {
    const setting = String(process.env.UPLOAD_TMP_CLEANUP || '').trim().toLowerCase();
    if (setting === 'off') return false;
    if (setting === 'on') return true;
    return String(process.env.NODE_ENV || '').toLowerCase() === 'production';
};

/** Removes stale temp files. Returns how many were removed. Never throws. */
export const cleanupStaleTmpUploads = async ({ dir = TMP_UPLOAD_DIR, now = Date.now() } = {}) => {
    const maxAgeMs = Math.max(MIN_AGE_MINUTES, minutes(process.env.UPLOAD_TMP_MAX_AGE_MINUTES, 60)) * 60 * 1000;
    let removed = 0;
    try {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isFile() || entry.name.startsWith('.')) continue; // keeps .gitkeep
            const full = path.join(dir, entry.name);
            try {
                const stat = await fs.stat(full);
                if (now - stat.mtimeMs < maxAgeMs) continue;
                await fs.unlink(full);
                removed += 1;
            } catch (err) {
                if (err?.code !== 'ENOENT') console.error('[tmp-cleanup] could not remove one file:', err?.code || err?.message);
            }
        }
    } catch (err) {
        console.error('[tmp-cleanup] could not read the temp folder:', err?.code || err?.message);
    }
    if (removed) console.log(`[tmp-cleanup] removed ${removed} abandoned temp upload(s).`);
    return removed;
};

export const startTmpUploadCleanupService = () => {
    if (!isTmpCleanupEnabled()) return null;
    const everyMs = minutes(process.env.UPLOAD_TMP_CLEANUP_INTERVAL_MINUTES, 30) * 60 * 1000;
    const timer = setInterval(() => { cleanupStaleTmpUploads(); }, everyMs);
    timer.unref?.();
    setTimeout(() => { cleanupStaleTmpUploads(); }, 60 * 1000).unref?.();
    return timer;
};
