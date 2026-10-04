import { useState } from 'react';
import { FileText, Monitor, Save, ShieldCheck, UserRound } from 'lucide-react';
import { readWorkspaceSettings, SETTINGS_KEY, type WorkspaceSettings } from '../services/workspaceSettings';

export const Settings = () => {
  const [tab, setTab] = useState('Workspace');
  const [settings, setSettings] = useState(readWorkspaceSettings);
  const [saved, setSaved] = useState(true);

  const update = (next: Partial<WorkspaceSettings>) => {
    const value = { ...settings, ...next };
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(value));
    document.documentElement.dataset.density = value.compactTables ? 'compact' : 'comfortable';
    window.dispatchEvent(new CustomEvent('cephavision-settings-updated', { detail: value }));
    setSettings(value);
    setSaved(false);
    window.setTimeout(() => setSaved(true), 250);
  };

  const tabs = ['Workspace', 'Reports', 'Privacy & data'];
  return <div className="mx-auto max-w-[1320px] space-y-5 px-4 py-6 sm:px-6 xl:px-8">
    <header><p className="text-[11px] uppercase tracking-[.18em] text-[#a99bff]">Local preferences</p><h1 className="mt-2 text-3xl font-medium tracking-tight text-[#f3efff]">Settings</h1><p className="mt-2 text-sm text-[#aaa4c0]">A few practical controls for this local workspace.</p></header>
    <section className="overflow-hidden rounded-xl border border-[#302b40] bg-[#191724]">
      <nav className="flex gap-1 overflow-x-auto border-b border-[#302b40] px-4" aria-label="Settings sections">{tabs.map(item => <button key={item} onClick={() => setTab(item)} className={`whitespace-nowrap border-b-2 px-4 py-4 text-sm transition-colors ${tab === item ? 'border-[#a99bff] text-white' : 'border-transparent text-[#928ba5] hover:text-[#e7e1f2]'}`}>{item}</button>)}</nav>
      <div className="max-w-4xl space-y-5 p-5 sm:p-7">
        {tab === 'Workspace' && <>
          <section className="rounded-xl border border-[#302b40] bg-[#14131c] p-5"><div className="flex items-start gap-3"><UserRound className="mt-0.5 h-5 w-5 text-[#a99bff]"/><div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-white">Workspace profile</h2><p className="mt-1 text-sm text-[#aaa4c0]">Display name is stored in this browser only.</p><label className="mt-4 block max-w-md text-sm text-[#c4bdd4]">Name<input value={settings.profileName} maxLength={60} onChange={event => update({ profileName: event.target.value })} className="mt-1.5 w-full rounded-lg border border-[#39334b] bg-[#100e18] px-3 py-2.5 text-sm text-white"/></label></div></div></section>
          <section className="rounded-xl border border-[#302b40] bg-[#14131c] p-5"><div className="flex items-start gap-3"><Monitor className="mt-0.5 h-5 w-5 text-[#a99bff]"/><div><h2 className="text-base font-semibold text-white">Reading density</h2><p className="mt-1 text-sm text-[#aaa4c0]">Comfortable spacing stays on by default. Compact tables only changes data rows.</p><label className="mt-4 flex items-center gap-3 text-sm text-[#ded8ec]"><input type="checkbox" checked={settings.compactTables} onChange={event => update({ compactTables: event.target.checked })} className="h-4 w-4 accent-[#a99bff]"/>Use compact tables</label></div></div></section>
        </>}
        {tab === 'Reports' && <section className="rounded-xl border border-[#302b40] bg-[#14131c] p-5"><div className="flex items-start gap-3"><FileText className="mt-0.5 h-5 w-5 text-[#a99bff]"/><div><h2 className="text-base font-semibold text-white">PDF report contents</h2><p className="mt-1 text-sm text-[#aaa4c0]">Choose which analysis sections are included in reports generated from the Reports page.</p><div className="mt-4 space-y-3"><label className="flex items-center gap-3 text-sm text-[#ded8ec]"><input type="checkbox" checked={settings.includeMeasurements} onChange={event => { if (!event.target.checked && !settings.includeLandmarks) return; update({ includeMeasurements: event.target.checked }); }} className="h-4 w-4 accent-[#a99bff]"/>Geometric measurements and validation notes</label><label className="flex items-center gap-3 text-sm text-[#ded8ec]"><input type="checkbox" checked={settings.includeLandmarks} onChange={event => { if (!event.target.checked && !settings.includeMeasurements) return; update({ includeLandmarks: event.target.checked }); }} className="h-4 w-4 accent-[#a99bff]"/>Landmark overlay and coordinate table</label></div></div></div></section>}
        {tab === 'Privacy & data' && <>
          <section className="rounded-xl border border-[#302b40] bg-[#14131c] p-5"><div className="flex items-start gap-4"><ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-[#53d6b0]"/><div><h2 className="text-lg font-semibold text-white">Patient information</h2><p className="mt-2 text-base leading-7 text-[#c4bfd2]">Patient records and uploaded images are stored by the local workspace. The sign-in screen is a convenience gate, not production-grade authentication. Use de-identified images unless your deployment has appropriate access controls, consent, and retention safeguards.</p></div></div></section>
        </>}
        <p aria-live="polite" className="flex items-center gap-2 text-sm text-[#b4aec5]"><Save className="h-5 w-5 text-[#53d6b0]"/>{saved ? 'Preferences saved in this browser.' : 'Saving preferences…'}</p>
      </div>
    </section>
  </div>;
};
