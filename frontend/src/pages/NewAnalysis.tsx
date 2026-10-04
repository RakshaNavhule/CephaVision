import React from 'react';
import { CheckCircle2, ChevronRight, ShieldCheck, UploadCloud } from 'lucide-react';
import { UploadPanel } from '../components/UploadPanel';

export const NewAnalysis: React.FC<{ onAnalyze: (file: File) => void }> = ({ onAnalyze }) => {
  return <div className="px-4 py-6 sm:px-6 sm:py-8 xl:px-8">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-5">
      <div>
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm font-semibold text-[#c8bdff]" aria-label="Analysis steps">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#30294b] px-3 py-2"><span className="grid h-6 w-6 place-items-center rounded-full bg-[#7965df] text-sm text-white">1</span>Image</span>
          <ChevronRight className="h-5 w-5 text-[#77708b]"/><span className="text-[#aaa4c0]">2 · Review</span>
          <ChevronRight className="h-5 w-5 text-[#77708b]"/><span className="text-[#aaa4c0]">3 · Save</span>
        </div>
        <h1 className="text-4xl font-semibold tracking-tight text-[#f3efff] sm:text-5xl">New analysis</h1>
        <p className="mt-2 text-lg text-[#c4bfd2]">Upload a lateral cephalogram to begin landmark review.</p>
      </div>
      <div className="inline-flex items-center gap-2 rounded-xl border border-[#32695a] bg-[#18332f] px-4 py-3 text-sm font-semibold text-[#8be6c7]"><ShieldCheck className="h-5 w-5"/>Image stays in this workspace</div>
    </header>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <UploadPanel onAnalyze={onAnalyze}/>
      <aside className="space-y-4">
        <section className="app-surface rounded-2xl p-5 sm:p-6">
          <h2 className="text-xl font-semibold text-white">Image checklist</h2>
          <div className="mt-4 space-y-4">{['Lateral view with the full profile visible', 'Skull base, teeth, and chin in frame', 'Sharp image without motion blur', 'Patient identifiers removed when possible'].map(tip => <p key={tip} className="flex items-start gap-3 text-base leading-6 text-[#d0cada]"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#61d8b2]"/>{tip}</p>)}</div>
        </section>
        <section className="rounded-2xl border border-[#3c3553] bg-[#191724]/95 p-5 sm:p-6">
          <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#30294b] text-[#c8bdff]"><UploadCloud className="h-6 w-6"/></span><h2 className="text-xl font-semibold text-white">Next</h2></div>
          <p className="mt-3 text-base leading-6 text-[#c4bfd2]">Review the landmark positions and angle estimates, make any needed corrections, then save the study to a patient record.</p>
        </section>
      </aside>
    </div>
    <p className="mt-5 text-center text-sm text-[#b4aec5]">JPG, PNG, or WEBP · Maximum 10 MB</p>
  </div>;
};
