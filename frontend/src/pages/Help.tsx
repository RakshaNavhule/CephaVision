import React, { useState } from 'react';
import { BookOpen, CircleHelp, Image, Ruler, Search, ShieldCheck, X } from 'lucide-react';

const articles = [
  { title: 'Start a study', desc: 'Upload an image, review points, and save.', icon: BookOpen, body: 'Choose New Analysis and upload a JPG, PNG, or WEBP image up to 10 MB, or select an example. Review point positions on the source image, correct any misplaced points, assign a patient, and save the study.' },
  { title: 'Image quality', desc: 'Prepare a clear lateral cephalogram.', icon: Image, body: 'Use a sharp lateral view with the skull base, teeth, and chin visible. Avoid motion blur and remove patient identifiers where possible. After upload, check the preview before starting the analysis.' },
  { title: 'Measurements and review', desc: 'Understand estimates and review flags.', icon: Ruler, body: 'SNA, SNB, ANB, and FMA are calculated from the current landmark positions. These are uncalibrated image-based estimates; verify the landmark placement and measurement protocol before clinical use. Review flags identify points or geometry that need attention.' },
  { title: 'Patient records', desc: 'Keep studies linked to the right patient.', icon: ShieldCheck, body: 'Create or select a patient when saving a study. Patient profiles and images are stored in the local project workspace. Use de-identified images unless your deployment has appropriate access controls, consent, and retention safeguards.' },
];

export const Help: React.FC = () => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<typeof articles[number] | null>(null);
  const visible = articles.filter(article => (article.title + ' ' + article.desc).toLowerCase().includes(query.toLowerCase()));
  return <div className="space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
    <header><p className="eyebrow text-[#c8bdff]">Guidance</p><h1 className="mt-2 text-4xl font-semibold text-white">Help & support</h1><p className="mt-2 text-base text-[#c4bfd2]">Practical guidance for image review and study records.</p></header>
    <div className="relative max-w-2xl"><Search className="absolute left-4 top-3.5 h-5 w-5 text-[#b4aec5]"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search help topics…" aria-label="Search help articles" className="w-full rounded-xl border border-[#3c3553] bg-[#191724] py-3 pl-12 pr-4 text-base text-white outline-none focus:border-[#a99bff]"/></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{visible.map(article => <button key={article.title} onClick={() => setSelected(article)} className="app-surface rounded-2xl p-5 text-left hover:border-[#62558f]"><span className="grid h-12 w-12 place-items-center rounded-xl bg-[#30294b]"><article.icon className="h-6 w-6 text-[#b9adff]"/></span><p className="mt-4 text-lg font-semibold text-white">{article.title}</p><p className="mt-2 text-base leading-relaxed text-[#c4bfd2]">{article.desc}</p><span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#c8bdff]">Read guide <CircleHelp className="h-4 w-4"/></span></button>)}</div>
    {visible.length===0&&<p className="rounded-xl border border-[#3c3553] bg-[#191724] p-6 text-base text-[#c4bfd2]">No help topics match that search.</p>}
    {selected&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation" onClick={event => { if (event.target===event.currentTarget) setSelected(null); }}><section role="dialog" aria-modal="true" aria-labelledby="help-title" className="w-full max-w-xl rounded-2xl border border-[#494064] bg-[#191724] p-6 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-sm uppercase tracking-wider text-[#c8bdff]">Help topic</p><h2 id="help-title" className="mt-2 text-2xl font-semibold text-white">{selected.title}</h2></div><button onClick={() => setSelected(null)} aria-label="Close help article" className="rounded-lg border border-[#3c3553] p-2 text-[#d8d1e4]"><X className="h-5 w-5"/></button></div><p className="mt-5 text-base leading-7 text-[#d0cada]">{selected.body}</p></section></div>}
  </div>;
};
