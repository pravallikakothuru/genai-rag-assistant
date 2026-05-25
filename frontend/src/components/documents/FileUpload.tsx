"use client";
import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { Upload, FileText, X, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { cn, formatBytes } from "@/lib/utils";
import { documentsAPI } from "@/lib/api";
import { UploadProgress } from "@/types";
import { toast } from "sonner";

interface FileUploadProps {
  onUploadComplete?: () => void;
}

export function FileUpload({ onUploadComplete }: FileUploadProps) {
  const [uploads, setUploads] = useState<UploadProgress[]>([]);

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      const newUploads: UploadProgress[] = acceptedFiles.map((file) => ({
        file,
        progress: 0,
        status: "uploading" as const,
      }));

      setUploads((prev) => [...prev, ...newUploads]);

      for (const upload of newUploads) {
        try {
          const response = await documentsAPI.upload(upload.file, (progress) => {
            setUploads((prev) =>
              prev.map((u) =>
                u.file === upload.file ? { ...u, progress } : u
              )
            );
          });

          setUploads((prev) =>
            prev.map((u) =>
              u.file === upload.file
                ? {
                    ...u,
                    status: "processing",
                    progress: 100,
                    document_id: response.data.document_id,
                  }
                : u
            )
          );

          // Poll for indexing completion
          setTimeout(() => {
            setUploads((prev) =>
              prev.map((u) =>
                u.file === upload.file ? { ...u, status: "done" } : u
              )
            );
            toast.success(`${upload.file.name} uploaded and queued for indexing`);
            onUploadComplete?.();
          }, 2000);
        } catch (error: any) {
          const message = error.response?.data?.detail || "Upload failed";
          setUploads((prev) =>
            prev.map((u) =>
              u.file === upload.file
                ? { ...u, status: "error", error: message }
                : u
            )
          );
          toast.error(`Failed to upload ${upload.file.name}: ${message}`);
        }
      }
    },
    [onUploadComplete]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "text/plain": [".txt"],
      "text/markdown": [".md"],
    },
    maxSize: 50 * 1024 * 1024, // 50MB
    multiple: true,
  });

  const removeUpload = (file: File) => {
    setUploads((prev) => prev.filter((u) => u.file !== file));
  };

  return (
    <div className="space-y-4">
      {/* Dropzone */}
      <div
        {...getRootProps()}
        className={cn(
          "border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all",
          isDragActive
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-muted/30"
        )}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center gap-3">
          <div className={cn(
            "w-12 h-12 rounded-xl flex items-center justify-center",
            isDragActive ? "bg-primary/10" : "bg-muted"
          )}>
            <Upload className={cn("w-6 h-6", isDragActive ? "text-primary" : "text-muted-foreground")} />
          </div>
          <div>
            <p className="font-medium text-sm">
              {isDragActive ? "Drop files here" : "Drag & drop files or click to browse"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              PDF, DOCX, TXT, MD — up to 50MB each
            </p>
          </div>
        </div>
      </div>

      {/* Upload Progress List */}
      {uploads.length > 0 && (
        <div className="space-y-2">
          {uploads.map((upload, i) => (
            <div
              key={i}
              className="flex items-center gap-3 p-3 rounded-lg border border-border bg-card"
            >
              <FileText className="w-5 h-5 text-muted-foreground flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium truncate">{upload.file.name}</span>
                  <span className="text-xs text-muted-foreground ml-2">
                    {formatBytes(upload.file.size)}
                  </span>
                </div>
                {upload.status === "uploading" && (
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-300"
                      style={{ width: `${upload.progress}%` }}
                    />
                  </div>
                )}
                {upload.status === "processing" && (
                  <p className="text-xs text-blue-500 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Processing and indexing...
                  </p>
                )}
                {upload.status === "done" && (
                  <p className="text-xs text-green-500 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Indexed successfully
                  </p>
                )}
                {upload.status === "error" && (
                  <p className="text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    {upload.error}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 flex-shrink-0">
                {upload.status === "uploading" && (
                  <span className="text-xs text-muted-foreground">{upload.progress}%</span>
                )}
                {(upload.status === "done" || upload.status === "error") && (
                  <button
                    onClick={() => removeUpload(upload.file)}
                    className="p-1 rounded hover:bg-muted"
                  >
                    <X className="w-3.5 h-3.5 text-muted-foreground" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
