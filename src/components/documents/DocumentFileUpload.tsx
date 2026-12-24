'use client';

/**
 * Drag and drop or choose a file, and its text comes back for the document form.
 * A PDF is read here in the browser; .txt and .md go through the extract route.
 */

import { useState, useCallback, useRef } from 'react';
import { Upload, File, Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { readPdfFile, readTextFile } from '@/services/documents/read-file';
import { WORD_NOT_READ } from '@/services/documents/textExtractor';

export interface ExtractedContent {
  title: string;
  content: string;
  fileType: string;
  fileName: string;
  /** Said when not all of the file is in `content`. */
  notice: string | null;
}

interface DocumentFileUploadProps {
  onContentExtracted: (content: ExtractedContent) => void;
  onError?: (error: string) => void;
  className?: string;
}

const ACCEPTED_EXTENSIONS = ['.txt', '.md', '.pdf'];
const WORD_EXTENSIONS = ['.doc', '.docx'];

type UploadState = 'idle' | 'dragging' | 'uploading' | 'success' | 'error';

export function DocumentFileUpload({
  onContentExtracted,
  onError,
  className,
}: DocumentFileUploadProps) {
  const [state, setState] = useState<UploadState>('idle');
  const [fileName, setFileName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    async (file: File) => {
      // Validate file type
      const extension = '.' + file.name.split('.').pop()?.toLowerCase();
      if (!ACCEPTED_EXTENSIONS.includes(extension)) {
        const error = WORD_EXTENSIONS.includes(extension)
          ? WORD_NOT_READ
          : `This kind of file cannot be read here. Use ${ACCEPTED_EXTENSIONS.join(', ')}.`;
        setErrorMessage(error);
        setState('error');
        onError?.(error);
        return;
      }

      // Validate file size (max 10MB)
      if (file.size > 10 * 1024 * 1024) {
        const error = 'This file is larger than 10 MB, so it was not read. Use a smaller one.';
        setErrorMessage(error);
        setState('error');
        onError?.(error);
        return;
      }

      setFileName(file.name);
      setState('uploading');
      setErrorMessage(null);

      try {
        const read = extension === '.pdf' ? await readPdfFile(file) : await readTextFile(file);
        setState('success');
        onContentExtracted({ ...read, fileName: file.name });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to process file';
        setErrorMessage(message);
        setState('error');
        onError?.(message);
      }
    },
    [onContentExtracted, onError]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setState('dragging');
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setState('idle');
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setState('idle');

      const files = e.dataTransfer.files;
      if (files.length > 0) {
        handleFile(files[0]);
      }
    },
    [handleFile]
  );

  const handleClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
        handleFile(files[0]);
      }
    },
    [handleFile]
  );

  const handleReset = useCallback(() => {
    setState('idle');
    setFileName(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  return (
    <div className={cn('w-full', className)}>
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS.join(',')}
        onChange={handleFileSelect}
        className="hidden"
      />

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={state === 'idle' || state === 'error' ? handleClick : undefined}
        className={cn(
          'relative rounded-lg border-2 border-dashed transition-all duration-200',
          'flex flex-col items-center justify-center p-8 text-center',
          state === 'idle' &&
            'border-strong bg-surface-raised hover:border-fg-primary hover:bg-surface-raised/80 cursor-pointer',
          state === 'dragging' && 'border-fg-primary bg-surface-raised/10 scale-[1.02]',
          state === 'uploading' && 'border-fg-primary bg-surface-raised/10 cursor-wait',
          state === 'success' && 'border-status-positive/40 bg-status-positive/10',
          state === 'error' && 'border-status-negative/40 bg-status-negative/10 cursor-pointer'
        )}
      >
        {state === 'idle' && (
          <>
            <div className="p-4 bg-surface-raised rounded-full mb-4">
              <Upload className="h-8 w-8 text-fg-primary" />
            </div>
            <h3 className="text-lg font-semibold text-fg-primary mb-1">Upload a file</h3>
            <p className="text-base text-fg-secondary mb-3">Drag & drop or click to browse</p>
            <div className="flex flex-wrap justify-center gap-2">
              {ACCEPTED_EXTENSIONS.map(ext => (
                <span
                  key={ext}
                  className="px-2 py-1 bg-surface-base rounded-md text-xs font-medium text-fg-secondary border border-default"
                >
                  {ext}
                </span>
              ))}
            </div>
          </>
        )}

        {state === 'dragging' && (
          <>
            <div className="p-4 bg-surface-raised rounded-full mb-4 animate-pulse">
              <Upload className="h-8 w-8 text-fg-primary" />
            </div>
            <h3 className="text-lg font-semibold text-fg-primary">Drop your file here</h3>
          </>
        )}

        {state === 'uploading' && (
          <>
            <div className="p-4 bg-surface-raised rounded-full mb-4">
              <Loader2 className="h-8 w-8 text-fg-primary animate-spin" />
            </div>
            <h3 className="text-lg font-semibold text-fg-primary mb-1">Processing...</h3>
            <p className="text-base text-fg-secondary">Extracting content from {fileName}</p>
          </>
        )}

        {state === 'success' && (
          <>
            <div className="p-4 bg-status-positive-subtle rounded-full mb-4">
              <CheckCircle className="h-8 w-8 text-status-positive" />
            </div>
            <h3 className="text-lg font-semibold text-status-positive mb-1">Content extracted!</h3>
            <p className="text-base text-status-positive mb-3">{fileName}</p>
            <button
              onClick={e => {
                e.stopPropagation();
                handleReset();
              }}
              className="text-sm text-status-positive hover:text-status-positive/80 font-medium underline"
            >
              Upload a different file
            </button>
          </>
        )}

        {state === 'error' && (
          <>
            <div className="p-4 bg-status-negative/10 rounded-full mb-4">
              <AlertCircle className="h-8 w-8 text-status-negative" />
            </div>
            <h3 className="text-lg font-semibold text-status-negative mb-1">Upload failed</h3>
            <p className="text-base text-status-negative mb-3">{errorMessage}</p>
            <p className="text-base text-fg-secondary">Click to try again</p>
          </>
        )}
      </div>
    </div>
  );
}
