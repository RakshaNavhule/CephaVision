import React, { useState } from 'react';
import type { Landmark } from '../services/api';
import { ListFilter, MapPin, Search, X } from 'lucide-react';

type ReviewLandmark = Landmark & { manually_corrected?: boolean };
interface LandmarkListProps { landmarks: ReviewLandmark[]; selectedLandmarkId: number | null; onSelectLandmark: (id: number | null) => void; }

export const LandmarkList: React.FC<LandmarkListProps> = ({ landmarks, selectedLandmarkId, onSelectLandmark }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const categories = ['ALL', 'Skeletal', 'Dental', 'Soft Tissue'];
  const filtered = landmarks.filter((point) => (category === 'ALL' || point.category === category) && (point.name + ' ' + point.symbol).toLowerCase().includes(search.toLowerCase()));

  return <section className="app-surface flex min-h-[560px] flex-col overflow-hidden rounded-2xl">
    <div className="border-b border-[#302b40] px-5 py-4"><div className="flex items-start justify-between"><div><p className="eyebrow text-[#b5a9ff]">Landmark review</p><h2 className="mt-1 text-base font-semibold text-[#f1edf8]">Detected landmarks <span className="text-[#928ba5]">({landmarks.length})</span></h2></div><MapPin className="h-5 w-5 text-[#b5a9ff]"/></div>
      <div className="relative mt-4"><Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#827b99]"/><input aria-label="Search 29 landmarks" value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="Search by name or symbol" className="w-full rounded-lg border border-[#39334b] bg-[#100e18] py-2 pl-9 pr-8 text-xs text-[#f3efff] placeholder:text-[#716b81] outline-none focus:border-[#8979da]"/>{search&&<button onClick={()=>setSearch('')} aria-label="Clear landmark search" className="absolute right-2 top-1.5 text-[#928ba5]"><X className="h-3.5 w-3.5"/></button>}</div>
      <div className="mt-3 flex gap-1 overflow-x-auto">{categories.map((item)=><button key={item} onClick={()=>setCategory(item)} className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[10px] font-medium ${category===item?'bg-[#30294b] text-[#d3caff]':'text-[#928ba5] hover:bg-white/[0.04]'}`}>{item==='ALL'&&<ListFilter className="mr-1 inline h-3 w-3"/>}{item}</button>)}</div>
    </div>
    <div className="max-h-[570px] flex-1 space-y-1.5 overflow-y-auto p-3">{filtered.length===0?<div className="py-14 text-center text-xs text-[#928ba5]">No landmarks match this filter.</div>:filtered.map((point)=>{
      const selected=point.id===selectedLandmarkId;
      const needsReview=point.confidence<0.5;
      return <button key={point.id} onClick={()=>onSelectLandmark(selected?null:point.id)} className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${selected?'border-[#7463b3] bg-[#252039]':'border-white/[0.06] hover:bg-white/[0.035]'}`}>
        <span className="flex min-w-0 items-center gap-2.5"><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg font-mono text-[10px] font-semibold ${selected?'bg-[#7965df] text-white':'bg-[#252039] text-[#c6bbff]'}`}>{String(point.id).padStart(2,'0')}</span><span className="min-w-0"><span className="block truncate text-xs font-medium text-[#e9e4f1]">{point.name}</span><span className="mt-0.5 block truncate text-[10px] text-[#928ba5]">{point.symbol} · {point.category}</span></span></span>
        <span className="flex shrink-0 flex-col items-end gap-1.5"><span className="font-mono text-sm text-[#c4bfd2]">{Math.round(point.x)}, {Math.round(point.y)}</span><span className="flex items-center gap-1.5">{needsReview&&<span className="rounded-md border border-[#73582f] bg-[#352a1b] px-2 py-1 text-xs font-semibold text-[#f2bc69]">Review</span>}{point.manually_corrected&&<span title="Manually corrected" className="rounded-md border border-[#8b79db]/30 bg-[#30294b] px-2 py-1 text-xs text-[#e1d9ff]">Edited</span>}</span></span>
      </button>;
    })}</div>
  </section>;
};
