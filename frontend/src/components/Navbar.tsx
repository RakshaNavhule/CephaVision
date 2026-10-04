import React, { useState } from 'react';
import { CircleHelp, FileText, FolderOpen, Home, MoreHorizontal, Settings, Stethoscope, UploadCloud, Users, X } from 'lucide-react';
import type { AppTab } from '../types';

interface NavbarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  profileName: string;
  onSignOut: () => void;
}
const primary = [
  { id: 'home' as const, label: 'Home', icon: Home },
  { id: 'new-analysis' as const, label: 'New Analysis', icon: UploadCloud },
  { id: 'patients' as const, label: 'Patients', icon: Users },
  { id: 'records' as const, label: 'Studies', icon: FolderOpen },
  { id: 'reports' as const, label: 'Reports', icon: FileText },
];
const secondary = [
  { id: 'settings' as const, label: 'Settings', icon: Settings },
  { id: 'help' as const, label: 'Help', icon: CircleHelp },
];

export const Navbar: React.FC<NavbarProps> = ({ activeTab, setActiveTab, profileName, onSignOut }) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const initials = profileName.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || 'CV';
  const navigate = (tab: AppTab) => { setActiveTab(tab); setMoreOpen(false); };

  return <>
    <aside className="hidden lg:flex min-h-screen self-stretch w-[240px] shrink-0 flex-col border-r border-[#39334b] bg-[#15131e] px-4 py-5">
      <button onClick={() => navigate('home')} className="flex items-center gap-3 px-2 text-left" aria-label="Go to CephaVision home">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#6755a5] bg-[#29243b]"><Stethoscope className="h-5 w-5 text-[#b4a6ff]"/></div>
        <div><p className="text-lg font-semibold tracking-tight text-[#f3efff]">Cepha<span className="text-[#b9adff]">Vision</span></p><p className="mt-0.5 text-xs text-[#c2bdd0]">Cephalometric review</p></div>
      </button>
      <nav className="mt-8 space-y-1.5" aria-label="Primary navigation">{primary.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => navigate(id)} aria-current={activeTab === id ? 'page' : undefined} className={'w-full flex items-center gap-3 rounded-lg px-3.5 py-3 text-[15px] font-medium ' + (activeTab === id ? 'bg-[#30294b] text-white shadow-sm' : 'text-[#d2cde0] hover:bg-[#211e2d]')}><Icon className={'w-5 h-5 ' + (activeTab === id ? 'text-[#b3a6ff]' : 'text-[#bdb3d5]')}/>{label}</button>)}</nav>
      <div className="my-5 border-t border-[#39334b]"/>
      <nav className="space-y-1.5" aria-label="Workspace navigation">{secondary.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => navigate(id)} aria-current={activeTab === id ? 'page' : undefined} className={'w-full flex items-center gap-3 rounded-lg px-3.5 py-3 text-[15px] font-medium ' + (activeTab === id ? 'bg-[#30294b] text-white' : 'text-[#d2cde0] hover:bg-[#211e2d]')}><Icon className={'w-5 h-5 ' + (activeTab === id ? 'text-[#b3a6ff]' : 'text-[#bdb3d5]')}/>{label}</button>)}</nav>
      <div className="mt-auto border-t border-[#39334b] pt-4"><div className="flex items-center gap-3 px-2"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#7965df] text-sm font-semibold text-white">{initials}</span><div className="min-w-0"><p className="truncate text-sm font-semibold text-[#f0ecfa]">{profileName}</p><button onClick={onSignOut} className="mt-0.5 text-sm text-[#c4bfd2] hover:text-white">Sign out</button></div></div></div>
    </aside>

    <header className="mobile-workspace-header lg:hidden sticky top-0 z-50 border-b border-[#39334b] bg-[#15131e]/95 px-4 py-3 backdrop-blur">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <button onClick={() => navigate('home')} className="flex min-w-0 items-center gap-2.5 text-left" aria-label="Go to CephaVision home">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#6755a5] bg-[#29243b]"><Stethoscope className="h-5 w-5 text-[#b4a6ff]"/></span>
          <span className="min-w-0"><span className="block text-base font-bold text-[#f3efff]">Cepha<span className="text-[#b9adff]">Vision</span></span><span className="block truncate text-sm text-[#c4bfd2]">{activeTab === 'new-analysis' ? 'New analysis' : activeTab === 'records' ? 'Studies' : activeTab === 'analysis' ? 'Analysis review' : activeTab[0].toUpperCase() + activeTab.slice(1)}</span></span>
        </button>
        <div className="relative flex shrink-0 items-center gap-2">
          <span className="hidden min-[420px]:grid h-9 w-9 place-items-center rounded-full bg-[#7965df] text-sm font-semibold text-white" aria-label={profileName}>{initials}</span>
          <button type="button" onClick={() => setMoreOpen(value => !value)} aria-expanded={moreOpen} aria-label={moreOpen ? 'Close more menu' : 'Open more menu'} className="grid h-10 w-10 place-items-center rounded-lg border border-[#39334b] bg-[#191724] text-[#ded8ec] hover:bg-[#29243b]">{moreOpen ? <X className="h-5 w-5"/> : <MoreHorizontal className="h-5 w-5"/>}</button>
          {moreOpen && <div className="absolute right-0 top-12 z-[70] w-64 rounded-xl border border-[#49425d] bg-[#191724] p-2 shadow-2xl">
            <p className="truncate px-3 py-2 text-sm font-semibold text-[#eee9f7]">{profileName}</p>
            {[...primary, ...secondary].map(({ id, label, icon: Icon }) => <button key={id} onClick={() => navigate(id)} aria-current={activeTab === id ? 'page' : undefined} className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-base ${activeTab === id ? 'bg-[#30294b] text-white' : 'text-[#d2cde0] hover:bg-[#211e2d]'}`}><Icon className="h-5 w-5 text-[#b9adff]"/>{label}</button>)}
            <div className="my-2 border-t border-[#39334b]"/>
            <button onClick={() => { setMoreOpen(false); onSignOut(); }} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-base text-[#ffb1bd] hover:bg-[#382329]">Sign out</button>
          </div>}
        </div>
      </div>
    </header>
  </>;
};
