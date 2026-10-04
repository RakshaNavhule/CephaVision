import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileImage, UploadCloud } from 'lucide-react';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const SUPPORTED = new Set(['jpg', 'jpeg', 'png', 'webp']);
interface UploadPanelProps { onAnalyze: (file: File) => void; }

export const UploadPanel: React.FC<UploadPanelProps> = ({ onAnalyze }) => {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const startTimer = useRef<number | undefined>(undefined);
  const previewUrl = React.useMemo(() => file ? URL.createObjectURL(file) : null, [file]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  useEffect(() => () => { if (startTimer.current !== undefined) window.clearTimeout(startTimer.current); }, []);

  const beginScan = (request: () => void) => {
    if (startTimer.current !== undefined) window.clearTimeout(startTimer.current);
    setIsPreparing(true);
    startTimer.current = window.setTimeout(() => {
      startTimer.current = undefined;
      setIsPreparing(false);
      request();
    }, 350);
  };

  const selectFile = (chosen?: File) => {
    if (!chosen || isPreparing) return;
    const extension = chosen.name.split('.').pop()?.toLowerCase() ?? '';
    if (!SUPPORTED.has(extension)) {
      setFile(null); setFileError('Choose a JPG, PNG, or WEBP image.');
    } else if (!chosen.size) {
      setFile(null); setFileError('This file is empty. Choose another image.');
    } else if (chosen.size > MAX_UPLOAD_BYTES) {
      setFile(null); setFileError('This image is larger than the 10 MB limit. Choose a smaller file.');
    } else {
      setFileError(null); setFile(chosen);
      beginScan(() => onAnalyze(chosen));
    }
    if (inputRef.current) inputRef.current.value = '';
  };
  const onDrop = (event: React.DragEvent<HTMLLabelElement>) => { event.preventDefault(); setDragging(false); if (!isPreparing) selectFile(event.dataTransfer.files?.[0]); };

  return <section className="app-surface overflow-hidden rounded-2xl">
    <div className="flex items-start justify-between border-b border-[#302b40] px-5 py-5"><div><p className="eyebrow text-blue-600">Step 01 · Image</p><h2 className="mt-1 text-xl font-semibold text-[#f3efff]">Add a cephalogram</h2><p className="mt-1 text-base text-[#c4bfd2]">Choose a clear lateral image to begin the review.</p></div><div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#29243b]"><UploadCloud className="h-6 w-6 text-[#b9adff]"/></div></div>
    <div className="space-y-5 p-5">
      <label onDragEnter={event => { event.preventDefault(); if (!isPreparing) setDragging(true); }} onDragOver={event => event.preventDefault()} onDragLeave={event => { if (event.currentTarget === event.target) setDragging(false); }} onDrop={onDrop} className={`group block cursor-pointer rounded-xl border border-dashed p-8 text-center transition-colors ${dragging ? 'border-[#a99bff] bg-[#211c31]' : 'border-[#62558f] bg-[#14131c] hover:bg-[#211e2d]'} ${isPreparing ? 'pointer-events-none opacity-60' : ''}`}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-[#30294b] transition-transform group-hover:scale-105"><FileImage className="h-7 w-7 text-[#a99bff]"/></div><p className="mt-4 text-lg font-semibold text-[#f3efff]">{dragging ? 'Drop image to select it' : file ? 'Image uploaded' : 'Drag and drop an image'}</p><p className="mt-1 text-base text-[#c4bfd2]">Browse for a JPG, PNG, or WEBP image · max 10 MB</p><span className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#7965df] px-5 py-3 text-base font-semibold text-white"><UploadCloud className="h-5 w-5"/>Browse files</span><input ref={inputRef} aria-label="Choose a cephalometric X-ray image" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" disabled={isPreparing} onChange={event => selectFile(event.target.files?.[0])} className="sr-only"/>
      </label>
      {fileError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700">{fileError}</p>}
      {previewUrl && <div className="flex items-center gap-4 rounded-xl border border-[#3c3553] bg-[#14131c] p-3"><div className="h-24 w-32 shrink-0 overflow-hidden rounded-lg bg-black"><img src={previewUrl} alt="Uploaded cephalometric image preview" className="h-full w-full object-contain"/></div><div className="min-w-0"><p className={`inline-flex items-center gap-1.5 text-sm font-semibold ${isPreparing?'text-[#c8bdff]':'text-[#61d8b2]'}`}><CheckCircle2 className="h-4 w-4"/>{isPreparing?'Image uploaded':'Image ready'}</p><p className="mt-1 truncate text-base font-medium text-[#e9e4f2]">{file?.name}</p><p className="mt-1 text-sm text-[#b4aec5]">{file ? `${(file.size/1024/1024).toFixed(2)} MB · ${isPreparing?'starting scan':'upload complete'}` : ''}</p></div>{file&&!isPreparing&&<button type="button" onClick={()=>{setFile(null);setFileError(null);}} className="ml-auto rounded-md border border-[#39334b] px-3 py-2 text-sm text-[#e3ddef] hover:bg-[#211e2d]">Remove</button>}</div>}
      {isPreparing&&<div role="status" aria-live="polite" className="flex items-center gap-3 rounded-xl border border-[#554a75] bg-[#211c31] px-4 py-3 text-base font-medium text-[#ded8ff]"><CheckCircle2 className="h-5 w-5 text-[#61d8b2]"/><span className="flex-1">Image uploaded. Starting scan…</span></div>}
    </div>
  </section>;
};
