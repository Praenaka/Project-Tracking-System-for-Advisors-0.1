import fs from "fs";
import path from "path";
import os from "os";
import { SubmissionItem, ProjectStatus, NoteItem } from "./types";

const LOCAL_DATA_PATH = path.join(process.cwd(), "data", "submissions.json");
const TMP_DATA_PATH = path.join(os.tmpdir(), "submissions.json");
const SUPABASE_PDF_BUCKET = "pdfs";

interface SupabaseRow {
  id: string;
  project_title: string;
  group_name: string;
  department: string;
  student_name: string;
  student_id: string;
  line_id: string;
  line_display_name?: string | null;
  line_picture_url?: string | null;
  pdf_file_name: string;
  pdf_file_url: string;
  submitted_at: string;
  status: string;
  notes: NoteItem[] | null;
}

function isVercel() {
  return !!(
    process.env.VERCEL ||
    process.env.VERCEL_URL ||
    process.env.VERCEL_REGION ||
    process.env.NEXT_PUBLIC_APP_URL?.includes("vercel.app")
  );
}

function getSupabaseConfig(): { url: string; secretKey: string } | null {
  let url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  let secretKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "";

  if ((!url || !secretKey) && !isVercel()) {
    try {
      const envPath = path.join(process.cwd(), ".env.local");
      if (fs.existsSync(envPath)) {
        const raw = fs.readFileSync(envPath, "utf-8");
        const matchUrl = raw.match(/(?:NEXT_PUBLIC_)?SUPABASE_URL="?([^"\n\r]+)"?/);
        const matchKey = raw.match(/SUPABASE_(?:SECRET_KEY|SERVICE_ROLE_KEY)="?([^"\n\r]+)"?/);
        if (matchUrl && !url) url = matchUrl[1].trim();
        if (matchKey && !secretKey) secretKey = matchKey[1].trim();
      }
    } catch {}
  }

  if (!url || !secretKey) return null;
  return { url: url.replace(/\/$/, ""), secretKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

function getSupabaseHeaders(secretKey: string, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: secretKey,
    ...extra,
  };
  // Legacy JWT keys (eyJ...) also use Authorization: Bearer; modern sb_secret_ keys must only use apikey
  if (!secretKey.startsWith("sb_")) {
    headers["Authorization"] = `Bearer ${secretKey}`;
  }
  return headers;
}

function rowToSubmission(row: SupabaseRow): SubmissionItem {
  return {
    id: row.id,
    projectTitle: row.project_title,
    groupName: row.group_name,
    department: row.department,
    studentName: row.student_name,
    studentId: row.student_id,
    lineId: row.line_id || "",
    lineDisplayName: row.line_display_name || undefined,
    linePictureUrl: row.line_picture_url || undefined,
    pdfFileName: row.pdf_file_name || "",
    pdfFileUrl: row.pdf_file_url || "",
    submittedAt: row.submitted_at,
    status: (row.status as ProjectStatus) || "PENDING",
    notes: Array.isArray(row.notes) ? row.notes : [],
  };
}

function submissionToRow(item: SubmissionItem): SupabaseRow {
  return {
    id: item.id,
    project_title: item.projectTitle,
    group_name: item.groupName,
    department: item.department,
    student_name: item.studentName,
    student_id: item.studentId,
    line_id: item.lineId || "",
    line_display_name: item.lineDisplayName ?? null,
    line_picture_url: item.linePictureUrl ?? null,
    pdf_file_name: item.pdfFileName || "",
    pdf_file_url: item.pdfFileUrl || "",
    submitted_at: item.submittedAt,
    status: item.status || "PENDING",
    notes: Array.isArray(item.notes) ? item.notes : [],
  };
}

// =========================================================================
// Fallback Local / Tmp File Storage (ใช้เมื่อยังไม่ได้ตั้งค่า Supabase)
// =========================================================================

export function ensureStorageDirs() {
  try {
    const tmpUploads = path.join(os.tmpdir(), "uploads");
    if (!fs.existsSync(tmpUploads)) {
      fs.mkdirSync(tmpUploads, { recursive: true });
    }
  } catch {}

  if (!isVercel()) {
    try {
      const publicUploads = path.join(process.cwd(), "public", "uploads");
      if (!fs.existsSync(publicUploads)) {
        fs.mkdirSync(publicUploads, { recursive: true });
      }
      const rootUploads = path.join(process.cwd(), "uploads");
      if (!fs.existsSync(rootUploads)) {
        fs.mkdirSync(rootUploads, { recursive: true });
      }
      const dataDir = path.join(process.cwd(), "data");
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
    } catch {}
  }
}

function readLocalSubmissions(): SubmissionItem[] {
  ensureStorageDirs();

  if (isVercel()) {
    try {
      if (fs.existsSync(TMP_DATA_PATH)) {
        const raw = fs.readFileSync(TMP_DATA_PATH, "utf-8");
        return JSON.parse(raw);
      }
    } catch {}
  }

  try {
    if (fs.existsSync(LOCAL_DATA_PATH)) {
      const raw = fs.readFileSync(LOCAL_DATA_PATH, "utf-8");
      const list = JSON.parse(raw);
      if (isVercel()) {
        try {
          fs.writeFileSync(TMP_DATA_PATH, raw, "utf-8");
        } catch {}
      }
      return list;
    }
  } catch (err) {
    console.error("Read submissions error:", err);
  }

  return [];
}

function writeLocalSubmissions(list: SubmissionItem[]): boolean {
  ensureStorageDirs();

  if (isVercel()) {
    try {
      fs.writeFileSync(TMP_DATA_PATH, JSON.stringify(list, null, 2), "utf-8");
      return true;
    } catch (err) {
      console.error("Save submissions to /tmp error:", err);
      return false;
    }
  }

  try {
    fs.writeFileSync(LOCAL_DATA_PATH, JSON.stringify(list, null, 2), "utf-8");
    return true;
  } catch (err) {
    try {
      fs.writeFileSync(TMP_DATA_PATH, JSON.stringify(list, null, 2), "utf-8");
      return true;
    } catch {}
    console.error("Save submissions error:", err);
    return false;
  }
}

// =========================================================================
// Public CRUD API (Supabase ถาวร -> fallback ไป JSON อัตโนมัติหากไม่มีคีย์)
// =========================================================================

export async function getSubmissions(): Promise<SubmissionItem[]> {
  const sb = getSupabaseConfig();
  if (sb) {
    const res = await fetch(
      `${sb.url}/rest/v1/submissions?select=*&order=submitted_at.desc`,
      {
        method: "GET",
        headers: getSupabaseHeaders(sb.secretKey),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase GET error (${res.status}): ${errText}`);
    }

    const rows: SupabaseRow[] = await res.json();
    return rows.map(rowToSubmission);
  }

  return readLocalSubmissions();
}

export async function getSubmissionById(id: string): Promise<SubmissionItem | null> {
  const sb = getSupabaseConfig();
  if (sb) {
    const res = await fetch(
      `${sb.url}/rest/v1/submissions?id=eq.${encodeURIComponent(id)}&select=*`,
      {
        method: "GET",
        headers: getSupabaseHeaders(sb.secretKey),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase GET by id error (${res.status}): ${errText}`);
    }

    const rows: SupabaseRow[] = await res.json();
    return rows.length > 0 ? rowToSubmission(rows[0]) : null;
  }

  const list = readLocalSubmissions();
  return list.find((item) => item.id === id) || null;
}

export async function createSubmission(item: SubmissionItem): Promise<SubmissionItem> {
  const sb = getSupabaseConfig();
  if (sb) {
    const res = await fetch(`${sb.url}/rest/v1/submissions`, {
      method: "POST",
      headers: getSupabaseHeaders(sb.secretKey, {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      }),
      body: JSON.stringify(submissionToRow(item)),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase INSERT error (${res.status}): ${errText}`);
    }

    const rows: SupabaseRow[] = await res.json();
    return rows.length > 0 ? rowToSubmission(rows[0]) : item;
  }

  const currentList = readLocalSubmissions();
  currentList.unshift(item);
  writeLocalSubmissions(currentList);
  return item;
}

export async function updateSubmission(
  id: string,
  updates: Partial<Pick<SubmissionItem, "status" | "notes">>
): Promise<SubmissionItem | null> {
  const sb = getSupabaseConfig();
  if (sb) {
    const payload: Record<string, unknown> = {};
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.notes !== undefined) payload.notes = updates.notes;

    const res = await fetch(
      `${sb.url}/rest/v1/submissions?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: getSupabaseHeaders(sb.secretKey, {
          "Content-Type": "application/json",
          Prefer: "return=representation",
        }),
        body: JSON.stringify(payload),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase UPDATE error (${res.status}): ${errText}`);
    }

    const rows: SupabaseRow[] = await res.json();
    return rows.length > 0 ? rowToSubmission(rows[0]) : null;
  }

  const list = readLocalSubmissions();
  const targetIndex = list.findIndex((item) => item.id === id);
  if (targetIndex === -1) return null;

  const updated: SubmissionItem = {
    ...list[targetIndex],
    ...(updates.status !== undefined ? { status: updates.status } : {}),
    ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
  };
  list[targetIndex] = updated;
  writeLocalSubmissions(list);
  return updated;
}

export async function deleteSubmission(id: string): Promise<SubmissionItem | null> {
  const sb = getSupabaseConfig();
  if (sb) {
    const res = await fetch(
      `${sb.url}/rest/v1/submissions?id=eq.${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: getSupabaseHeaders(sb.secretKey, {
          Prefer: "return=representation",
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase DELETE error (${res.status}): ${errText}`);
    }

    const rows: SupabaseRow[] = await res.json();
    if (rows.length === 0) return null;
    const removed = rowToSubmission(rows[0]);

    // ลบไฟล์ PDF ออกจาก Supabase Storage ด้วย (best-effort)
    const publicPrefix = `${sb.url}/storage/v1/object/public/${SUPABASE_PDF_BUCKET}/`;
    if (removed.pdfFileUrl && removed.pdfFileUrl.startsWith(publicPrefix)) {
      const storagePath = removed.pdfFileUrl.slice(publicPrefix.length);
      try {
        await fetch(
          `${sb.url}/storage/v1/object/${SUPABASE_PDF_BUCKET}/${storagePath}`,
          {
            method: "DELETE",
            headers: getSupabaseHeaders(sb.secretKey),
          }
        );
      } catch {}
    }

    return removed;
  }

  const list = readLocalSubmissions();
  const targetIndex = list.findIndex((item) => item.id === id);
  if (targetIndex === -1) return null;

  const removedItem = list.splice(targetIndex, 1)[0];
  writeLocalSubmissions(list);
  return removedItem;
}

// =========================================================================
// File Storage (Supabase Storage ถาวร -> fallback /tmp หรือ public/uploads)
// =========================================================================

export async function saveUploadedFile(file: File): Promise<{ fileName: string; fileUrl: string }> {
  const timestamp = Date.now();
  const sanitizedFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const savedFileName = `${timestamp}_${sanitizedFileName}`;
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  // 1. หากเชื่อมต่อ Supabase แล้ว อัปโหลดขึ้น Supabase Storage (ถาวร)
  const sb = getSupabaseConfig();
  if (sb) {
    const uploadRes = await fetch(
      `${sb.url}/storage/v1/object/${SUPABASE_PDF_BUCKET}/${encodeURIComponent(savedFileName)}`,
      {
        method: "POST",
        headers: getSupabaseHeaders(sb.secretKey, {
          "Content-Type": file.type || "application/pdf",
          "x-upsert": "true",
        }),
        body: new Uint8Array(arrayBuffer),
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`ไม่สามารถอัปโหลดไฟล์ PDF ไปยัง Supabase Storage ได้: ${errText}`);
    }

    const publicUrl = `${sb.url}/storage/v1/object/public/${SUPABASE_PDF_BUCKET}/${encodeURIComponent(savedFileName)}`;
    return { fileName: file.name, fileUrl: publicUrl };
  }

  // 2. Fallback (Local / Tmp)
  ensureStorageDirs();
  const fileUrl = `/api/uploads/${savedFileName}`;

  const tmpFilePath = path.join(os.tmpdir(), "uploads", savedFileName);
  try {
    const tmpDir = path.join(os.tmpdir(), "uploads");
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(tmpFilePath, buffer);
  } catch (err) {
    console.error("Failed to write to /tmp/uploads:", err);
    throw new Error("ไม่สามารถบันทึกไฟล์ได้: " + (err as Error).message);
  }

  if (!isVercel()) {
    try {
      const publicFilePath = path.join(process.cwd(), "public", "uploads", savedFileName);
      fs.writeFileSync(publicFilePath, buffer);
    } catch {}
  }

  return { fileName: file.name, fileUrl };
}

export function getUploadedFile(filename: string): Buffer | null {
  try {
    const tmpPath = path.join(os.tmpdir(), "uploads", filename);
    if (fs.existsSync(tmpPath)) {
      return fs.readFileSync(tmpPath);
    }
  } catch {}

  try {
    const publicPath = path.join(process.cwd(), "public", "uploads", filename);
    if (fs.existsSync(publicPath)) {
      return fs.readFileSync(publicPath);
    }
  } catch {}

  try {
    const rootPath = path.join(process.cwd(), "uploads", filename);
    if (fs.existsSync(rootPath)) {
      return fs.readFileSync(rootPath);
    }
  } catch {}

  return null;
}
