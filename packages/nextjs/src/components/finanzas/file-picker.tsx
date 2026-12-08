"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/primitives";

type FilePickerProps = {
  label: string;
  accept: string;
  allowedTypes: string;
  capture?: "environment" | "user";
  disabled?: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

export function FilePicker({ label, accept, allowedTypes, capture, disabled = false, onChange }: FilePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  return (
    <div className="min-w-0 w-full space-y-2">
      <p className="text-sm font-medium text-ink">{label}</p>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        aria-label={label}
        accept={accept}
        capture={capture}
        disabled={disabled}
        onChange={(event) => {
          setFileName(event.target.files?.[0]?.name ?? null);
          onChange(event);
        }}
      />
      <Button type="button" variant="secondary" className="max-w-full" disabled={disabled} onClick={() => inputRef.current?.click()}>
        Elegir archivo
      </Button>
      {fileName && <p title={fileName} className="truncate text-sm text-ink">{fileName}</p>}
      <p className="text-xs text-ink-soft">{allowedTypes} · Hasta 6 MB</p>
    </div>
  );
}
