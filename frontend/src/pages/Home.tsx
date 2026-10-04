import React from 'react';
import { Activity, ArrowRight, MessageCircle, CircleAlert, Clock3, FilePlus2, ScanLine } from 'lucide-react';
import type { SavedAnalysis } from '../services/api';

interface HomeProps {
  analyses: SavedAnalysis[];
  onStartAnalysis: () => void;
  onOpenAnalysis: (id: string) => void;
  onViewStudies: () => void;
  onViewAssistant: () => void;
}

export const Home: React.FC<HomeProps> = ({ analyses, onStartAnalysis, onOpenAnalysis, onViewStudies, onViewAssistant }) => {
  const latest = analyses[0];
  const needsReview = analyses.filter((item) => item.validation.warning_count > 0).length;
  return <div className="px-4 sm:px-6 xl:px-8 py-5 sm:py-7 space-y-4">
    <section className="grid items-center gap-5 xl:grid-cols-[minmax(300px,.78fr)_minmax(0,1.42fr)] xl:gap-7">
      <div className="flex min-w-0 flex-col justify-center py-3 sm:py-5 xl:py-8 xl:pr-2">
        <p className="text-sm uppercase tracking-[.16em] text-[#c4bfd2]">Cephalometric review</p>
        <h1 className="mt-4 max-w-[12ch] text-[clamp(2.35rem,3.65vw,3.5rem)] leading-[1.06] font-medium tracking-[-.04em] text-balance text-[#f4f0ff]">Understand facial structure <span className="text-[#b9adff]">with precision.</span></h1>
        <p className="mt-5 max-w-md text-base leading-7 text-[#c4bfd2]">Review landmark positions, measurements, and image-based findings in one focused workspace.</p>
        <button onClick={onStartAnalysis} className="mt-6 flex w-full max-w-[420px] items-center gap-4 rounded-xl border border-[#6755a5] bg-[#302547] p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:bg-[#392d56] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b9adff]">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#8069eb] text-white"><FilePlus2 className="h-5 w-5"/></span>
          <span className="min-w-0 flex-1"><span className="block text-base font-semibold text-white">New analysis</span><span className="mt-1 block text-sm text-[#d0cada]">Upload a cephalogram to begin landmark review</span></span><ArrowRight className="h-5 w-5 text-[#b8aaff]"/>
        </button>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={onViewStudies} className="min-w-0 rounded-xl border border-[#302b40] bg-[#191724]/90 p-3 text-left transition hover:border-[#62558f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9adff]"><div className="flex items-center gap-2 text-[#b9adff]"><Activity className="h-5 w-5 shrink-0"/><span className="text-sm font-semibold">{analyses.length} saved studies</span></div><p className="mt-1 text-sm text-[#c4bfd2]">Open study records</p></button>
          <button onClick={onViewAssistant} className="min-w-0 rounded-xl border border-[#302b40] bg-[#191724]/90 p-3 text-left transition hover:border-[#62558f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9adff]"><div className="flex items-center gap-2 text-[#b9adff]"><MessageCircle className="h-5 w-5 shrink-0"/><span className="text-sm font-semibold">Interpretation</span></div><p className="mt-1 text-sm text-[#c4bfd2]">Review study findings</p></button>
        </div>
      </div>

      <div className="flex h-[clamp(360px,42vw,620px)] min-w-0 flex-col overflow-hidden rounded-2xl border border-[#3c3553] bg-[#11101a] shadow-[0_18px_60px_rgba(0,0,0,.2)]">
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[#0a0910]">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_55%_40%,rgba(100,73,208,.34),transparent_58%)]"/>
          <div className="absolute inset-0 bg-[linear-gradient(135deg,transparent_47%,rgba(169,140,255,.2)_48%,transparent_49%),linear-gradient(25deg,transparent_53%,rgba(169,140,255,.16)_54%,transparent_55%)]"/>
          <div className="absolute left-3 top-3 sm:left-4 sm:top-4 rounded-lg border border-white/10 bg-[#100e18]/90 px-3 py-2 backdrop-blur-sm"><p className="text-sm font-semibold text-white">Landmark review</p><p className="mt-1 text-xs text-[#e0dbea]">29 editable positions</p></div>
          <div className="absolute right-[26%] top-[36%] h-3 w-3 rounded-full border-2 border-white bg-[#bc9bff] shadow-[0_0_18px_5px_rgba(169,140,255,.75)]"/>
          <div className="absolute right-[23%] top-[58%] h-3 w-3 rounded-full border-2 border-white bg-[#a78bfa] shadow-[0_0_18px_5px_rgba(169,140,255,.75)]"/>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#3c3553] bg-[#191724] px-4 py-3 sm:px-5">
          <div className="min-w-0"><p className="text-sm font-semibold text-[#f0ecfa]">Analysis preview</p><p className="mt-0.5 text-sm text-[#c4bfd2]">Measurements and image findings</p></div>
          <span className="shrink-0 rounded-full border border-[#554a75] bg-[#29243b] px-3 py-2 text-sm font-medium text-white">29 landmarks</span>
        </div>
      </div>
    </section>

    <section className="grid grid-cols-2 gap-2 xl:grid-cols-4 xl:gap-3">{[
      { icon: ScanLine, value: '29', label: 'Landmarks per study' },
      { icon: Activity, value: String(analyses.length), label: 'Saved analyses' },
      { icon: CircleAlert, value: String(needsReview), label: 'Studies to review' },
      { icon: Clock3, value: latest ? new Date(latest.created_at).toLocaleDateString() : '—', label: 'Last saved study' },
    ].map(({icon:Icon,value,label})=><div key={label} className="flex min-w-0 items-center gap-3 rounded-xl border border-[#302b40] bg-[#191724] p-3 sm:p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#29243b] text-[#b9adff]"><Icon className="h-5 w-5"/></span><span className="min-w-0"><span className="block truncate text-base font-semibold text-[#f0ecfa]">{value}</span><span className="mt-0.5 block text-sm text-[#c4bfd2]">{label}</span></span></div>)}</section>

    <section className="rounded-2xl border border-[#3c3553] bg-[#191724]/95 p-4 sm:p-5" aria-labelledby="analysis-history-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 id="analysis-history-title" className="text-xl font-semibold text-[#f0ecfa]">Analysis history</h2><p className="mt-1 text-sm text-[#c4bfd2]">Open a saved study to continue its review.</p></div>
        <div className="flex items-center gap-3"><span className="text-sm text-[#c4bfd2]">{analyses.length} saved</span><button onClick={onViewStudies} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#554a75] px-3 text-sm font-medium text-[#d8d0ff] transition hover:border-[#8e79da] hover:bg-[#29243b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9adff]">All studies <ArrowRight className="h-4 w-4"/></button></div>
      </div>
      {analyses.length > 0 ? <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-4">{analyses.slice(0,8).map((analysis) => <button key={analysis.id} onClick={() => onOpenAnalysis(analysis.id)} title={analysis.image.filename} className="group flex min-w-0 items-center gap-3 rounded-xl border border-[#302b40] bg-[#12111a] p-3 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[#7161a8] hover:bg-[#201c2c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9adff]"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[#29243b] text-[#c3b8ff] transition group-hover:bg-[#392f57]"><ScanLine className="h-5 w-5"/></span><span className="min-w-0 flex-1"><span className="block truncate text-base font-medium text-[#f0ecfa]">{analysis.image.filename}</span><span className="mt-1 block text-sm text-[#c4bfd2]">{new Date(analysis.created_at).toLocaleString()}</span></span><span className={`shrink-0 rounded-full px-2.5 py-1 text-sm ${analysis.validation.warning_count ? 'bg-amber-400/10 text-amber-200' : 'bg-emerald-400/10 text-emerald-200'}`}>{analysis.validation.warning_count ? 'Review' : 'Saved'}</span></button>)}</div> : <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#554a75] bg-[#12111a] px-4 py-8 text-center"><ScanLine className="h-8 w-8 text-[#a99bff]"/><p className="mt-3 text-base font-medium text-[#f0ecfa]">No saved studies yet</p><p className="mt-1 text-sm text-[#c4bfd2]">Your completed analyses will appear here.</p><button onClick={onStartAnalysis} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#8069eb] px-4 text-sm font-semibold text-white transition hover:bg-[#927df2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d8d0ff]">Start an analysis <ArrowRight className="h-4 w-4"/></button></div>}
    </section>
  </div>;
};
