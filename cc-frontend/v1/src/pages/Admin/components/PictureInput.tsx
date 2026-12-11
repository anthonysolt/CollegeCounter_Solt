import { useRef, useState } from "react";
import imageCompression from "browser-image-compression";
import { ImageUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/shadcn-io/spinner";
import Logo from "@/components/Logo";
import { useToast } from "../lib/feedback";

// The backend resizes again on upload; this just keeps the upload small
const COMPRESSION = {
  maxSizeMB: 0.5,
  maxWidthOrHeight: 512,
  useWebWorker: true,
  preserveExif: false,
};

// Shows the current picture and lets the admin pick a new one. The picked
// file is compressed and handed to onPick; the parent decides when to upload.
export function PictureInput({
  current,
  pending,
  onPick,
  onClear,
  type,
  disabled,
}: {
  current?: string | null;
  // A picked file not yet uploaded, shown instead of current
  pending?: File | null;
  onPick: (file: File) => void;
  onClear?: () => void;
  type: "team" | "player";
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [compressing, setCompressing] = useState(false);
  const toast = useToast();

  // An object URL for the pending file, made when the file changes
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(
    null,
  );
  if (pending && preview?.file !== pending) {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview({ file: pending, url: URL.createObjectURL(pending) });
  } else if (!pending && preview) {
    URL.revokeObjectURL(preview.url);
    setPreview(null);
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await imageCompression(file, COMPRESSION);
      onPick(new File([compressed], file.name, { type: compressed.type }));
    } catch (error) {
      console.error("Image compression failed:", error);
      toast.error("Couldn't read that image", String(error));
    } finally {
      setCompressing(false);
      input.value = "";
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="relative size-24 shrink-0 overflow-hidden rounded-xl border-2">
        {preview ? (
          <img
            src={preview.url}
            alt="New picture"
            className="size-full object-cover"
          />
        ) : (
          <Logo
            src={current ?? undefined}
            type={type}
            className="size-full object-cover"
          />
        )}
        {compressing && (
          <div className="bg-background/70 absolute inset-0 flex items-center justify-center">
            <Spinner />
          </div>
        )}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || compressing}
          onClick={() => inputRef.current?.click()}
        >
          <ImageUp /> {current || pending ? "Replace picture" : "Upload picture"}
        </Button>
        {pending && onClear && (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            <X /> Keep current picture
          </Button>
        )}
        {pending && (
          <p className="text-muted-foreground text-xs">
            Uploads when you save
          </p>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFile}
        />
      </div>
    </div>
  );
}
