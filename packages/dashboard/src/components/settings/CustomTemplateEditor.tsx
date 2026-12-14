import { useDeferredValue, useMemo } from "react";
import { fieldsTableHtml, renderCustomHtml, sanitizeEmailHtml, utf8Bytes } from "../../../../../src/server/email/customHtml";
import { CUSTOM_TEMPLATE_MAX_BYTES } from "../../lib/api";
import { Textarea } from "../ui/input";
import { Field } from "../ui/label";

const TOKENS: { token: string; text: string }[] = [
  { token: "{{form_name}}", text: "the form's name" },
  { token: "{{submitted_at}}", text: "date and time (UTC)" },
  { token: "{{field:name}}", text: "one field's value" },
  { token: "{{fields_table}}", text: "every field in a table" },
  { token: "{{dashboard_link}}", text: "link to the submission" },
];

export const STARTER_TEMPLATE = `<h2 style="margin:0 0 12px;font-size:18px">New message on {{form_name}}</h2>
<p style="margin:0 0 16px">From {{field:name}} ({{field:email}}), {{submitted_at}}.</p>
{{fields_table}}
<p style="margin:16px 0 0"><a href="{{dashboard_link}}" style="color:#1a7256">Open in the dashboard</a></p>`;

/** Sample values for the preview: the form's own field names when known. */
function sampleFields(names: string[]): Record<string, string> {
  const base: Record<string, string> = { name: "Ada Lovelace", email: "ada@example.com", message: "Hello! I'd like a quote for the spring project." };
  const out: Record<string, string> = {};
  for (const n of names.length ? names.slice(0, 8) : Object.keys(base)) out[n] = base[n.toLowerCase()] ?? `Sample ${n}`;
  return out;
}

/**
 * W1-D: the "Custom HTML" template. Monospace editor, token help and a live preview in a sandboxed iframe
 * (sandbox="", no scripts, no same origin). The preview runs the same sanitiser as the server, so it shows what
 * will be sent; the footer stands in for the one every email gets.
 */
export function CustomTemplateEditor({
  value,
  onChange,
  fieldNames,
  formName,
  error,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  fieldNames: string[];
  formName: string;
  error?: string | null;
  disabled?: boolean;
}) {
  const bytes = utf8Bytes(value);
  const deferred = useDeferredValue(value);
  const preview = useMemo(() => {
    const fields = sampleFields(fieldNames);
    const body = renderCustomHtml(sanitizeEmailHtml(deferred, { allowTokenUrls: true }), {
      formName,
      submittedAt: new Date().toUTCString(),
      fields,
      fieldsTableHtml: fieldsTableHtml(fields),
      dashboardLink: "https://example.com/forms/preview",
    });
    return (
      `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:16px;background:#fff">` +
      `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.5;color:#111">${body}` +
      `<p style="color:#6b685f;font-size:12px;line-height:1.5;margin-top:20px">Submitted just now. Sent by WebfreeForm because this address is a verified recipient of this form. ` +
      `<u>Unsubscribe</u> from these emails.</p></div></body></html>`
    );
  }, [deferred, fieldNames, formName]);

  return (
    <div className="space-y-4">
      <Field
        id="s-template-html"
        label="Custom HTML"
        hint="Inline styles only. Scripts, forms, embeds and tracking are removed when you save. Links must start with https:// or mailto:."
        error={error}
        aside={
          <span className={bytes > CUSTOM_TEMPLATE_MAX_BYTES ? "text-[12px] text-soft-red tabular-nums" : "text-[12px] text-ash tabular-nums"}>
            {(bytes / 1024).toFixed(1)}/{CUSTOM_TEMPLATE_MAX_BYTES / 1024} KB
          </span>
        }
      >
        <Textarea
          id="s-template-html"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={12}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          wrap="off"
          className="font-mono text-[12.5px] leading-5"
          placeholder={STARTER_TEMPLATE}
          aria-describedby="s-template-html-hint s-template-tokens"
          aria-invalid={bytes > CUSTOM_TEMPLATE_MAX_BYTES || undefined}
        />
      </Field>
      <div id="s-template-tokens">
        <p className="mb-1.5 text-[12.5px] text-fog">Tokens (values are escaped):</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-fog">
          {TOKENS.map((t) => (
            <li key={t.token}>
              <code className="font-mono text-[12px] text-mist">{t.token}</code> {t.text}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-1.5 text-sm/5 font-[510] text-mist">Preview with sample data</p>
        <p className="mb-1.5 text-[12.5px] text-fog">Images from other sites show in the email but not in this preview.</p>
        <iframe
          title="Email preview"
          sandbox=""
          srcDoc={preview}
          className="h-80 w-full rounded-[8px] border border-white/[0.08] bg-white"
          referrerPolicy="no-referrer"
          loading="lazy"
        />
      </div>
    </div>
  );
}
