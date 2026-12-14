import { Download, File, FileArchive, FileImage, FileSpreadsheet, FileText } from "lucide-react";
import { api, type AttachmentInfo } from "../../lib/api";
import { Badge } from "../ui/badge";

/**
 * Files sent with a submission (WP2). Placed in the submission detail sheet by SubmissionsTab.
 * Each link opens the dashboard redirect route, which checks ownership and hands out a fresh 5-minute download
 * link; the page never sees a storage key. The extension is shown on its own so a name like "photo.png.exe" or
 * one with hidden direction marks can't pass for another type (T32).
 */
export function Attachments({ formId, submissionId, attachments }: { formId: string; submissionId: string; attachments: AttachmentInfo[] }) {
  if (attachments.length === 0) return null;
  return (
    <section aria-labelledby={`files-${submissionId}`}>
      <h3 id={`files-${submissionId}`} className="mb-2 text-[12.5px] font-[510] text-fog">
        Files ({attachments.length})
      </h3>
      <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-[8px] shadow-card">
        {attachments.map((a) => {
          const { stem, ext } = splitName(a.filename);
          const Icon = iconFor(a.contentType);
          return (
            <li key={a.id} className="flex items-center gap-3 px-4 py-3">
              <Icon className="size-4 shrink-0 text-fog" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-paper" title={a.filename}>
                  {stem}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-fog">
                  {ext && <span className="font-mono text-[11.5px] tracking-normal text-mist uppercase">{ext}</span>}
                  <span className="tabular-nums">{formatBytes(a.size)}</span>
                  {a.fieldName && <span className="min-w-0 truncate">from {a.fieldName}</span>}
                  {a.unscanned && (
                    <Badge variant="warning">
                      Not scanned
                    </Badge>
                  )}
                </p>
              </div>
              <a
                href={api.submissions.fileUrl(formId, submissionId, a.id)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Download ${a.filename}`}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-[6px] text-mist hover:bg-white/5 hover:text-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soft-lime pointer-coarse:size-10"
              >
                <Download className="size-4" aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
      {attachments.some((a) => a.unscanned) && (
        <p className="mt-2 text-[12.5px] text-fog">Archives and office files aren't checked for malware. Open them with care.</p>
      )}
    </section>
  );
}

function splitName(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return { stem: name, ext: "" };
  return { stem: name.slice(0, dot), ext: name.slice(dot + 1) };
}

function iconFor(type: string) {
  if (type.startsWith("image/")) return FileImage;
  if (type === "application/zip") return FileArchive;
  if (type === "text/csv" || type.includes("spreadsheet")) return FileSpreadsheet;
  if (type === "application/pdf" || type.startsWith("text/") || type.includes("wordprocessing") || type.includes("presentation")) return FileText;
  return File;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
