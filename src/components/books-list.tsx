import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, CircleHelp, Download, LoaderCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { glossary, toCsv } from "@/lib/books-daily";

/** Saves a file from the browser; on phones it offers the share sheet so it can be saved to Files. */
export async function deliverFile(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export const downloadCsv = (rows: Record<string, string | number>[], filename: string) =>
  deliverFile(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }), filename);

/** Search box whose text is applied after a short pause, so the list is not reloaded on every key. */
export function SearchBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <label className="list-search">
      <Search aria-hidden />
      <span className="sr-only">{label}</span>
      <Input type="search" placeholder={`${label}…`} value={text} onChange={(event) => setText(event.target.value)} />
    </label>
  );
}
export function SelectBox<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return (
    <label className="list-select">
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
/** Exports every matching record, not just the page on screen. */
export function ExportButton({ filename, load }: { filename: string; load: () => Promise<Record<string, string | number>[]> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const rows = await load();
          if (!rows.length) toast.info("There is nothing to export");
          else await downloadCsv(rows, filename);
        } catch {
          toast.error("The export failed. Please try again.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
      Export
    </Button>
  );
}
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize && page === 0) return total ? <p className="list-count">{total} {total === 1 ? "record" : "records"}</p> : null;
  return (
    <div className="list-pager">
      <span>
        {page * pageSize + 1}–{Math.min(total, (page + 1) * pageSize)} of {total}
      </span>
      <Button variant="outline" size="icon" aria-label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)}>
        <ChevronLeft />
      </Button>
      <span>
        Page {page + 1} of {pages}
      </span>
      <Button variant="outline" size="icon" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>
        <ChevronRight />
      </Button>
    </div>
  );
}
/** A short explanation of an accounting word, opened by tapping the question mark. */
export function Term({ name, children }: { name: keyof typeof glossary | string; children?: ReactNode }) {
  const text = glossary[name];
  if (!text) return <>{children ?? name}</>;
  return (
    <span className="term">
      {children ?? name}
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className="term-button" aria-label={`What does ${name} mean?`}>
            <CircleHelp />
          </button>
        </PopoverTrigger>
        <PopoverContent className="term-popover">
          <strong>{name}</strong>
          <p>{text}</p>
        </PopoverContent>
      </Popover>
    </span>
  );
}
/**
 * Lets every table inside it turn into stacked cards on phones: each cell is labelled with its
 * column heading, so nothing needs sideways scrolling.
 */
export function CardTables({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const label = () => {
      for (const table of node.querySelectorAll("table")) {
        const heads = [...table.querySelectorAll("thead th")].map((cell) => cell.textContent?.trim() ?? "");
        for (const row of table.querySelectorAll("tbody tr")) {
          [...row.children].forEach((cell, index) => {
            const text = heads[index] ?? "";
            if (cell.getAttribute("data-label") !== text) cell.setAttribute("data-label", text);
          });
        }
      }
    };
    label();
    const observer = new MutationObserver(label);
    observer.observe(node, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={`card-tables ${className ?? ""}`}>
      {children}
    </div>
  );
}
