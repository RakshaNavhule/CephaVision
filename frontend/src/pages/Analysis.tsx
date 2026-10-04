import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, ArrowLeft, MessageCircle, Check, Download, Eye, Loader2, RotateCcw, Save, ShieldCheck, Undo2, Redo2 } from 'lucide-react';
import { ImageViewer } from '../components/ImageViewer';
import { LandmarkList } from '../components/LandmarkList';
import { askAnalysisAssistant, validateReview } from '../services/api';
import type { AnalysisImageMeta, AnalysisResult, Landmark, PatientRecord } from '../services/api';

type View = 'Landmarks' | 'Measurements' | 'Interpretation';
interface Props {
  result: AnalysisResult | null;
  processingImage: AnalysisImageMeta | null;
  isProcessing: boolean;
  processingError: string;
  onRetryProcessing: () => void;
  recordId: string | null;
  initialLandmarks?: Landmark[];
  assignedPatientId: string | null;
  patients: PatientRecord[];
  isSaving: boolean;
  onNewAnalysis: () => void;
  onSave: (result: AnalysisResult, original: Landmark[], patientId: string | null, recordId: string | null) => Promise<void>;
}

export const Analysis: React.FC<Props> = ({ result, processingImage, isProcessing, processingError, onRetryProcessing, recordId, initialLandmarks, assignedPatientId, patients, isSaving, onNewAnalysis, onSave }) => {
  const [current, setCurrent] = useState(result);
  const [original, setOriginal] = useState<Landmark[]>(initialLandmarks ?? result?.landmarks ?? []);
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState<View>('Landmarks');
  const [patientId, setPatientId] = useState<string>(assignedPatientId ?? '');
  const [reviewMode, setReviewMode] = useState(false);
  const [undoStack, setUndoStack] = useState<Landmark[][]>([]);
  const [redoStack, setRedoStack] = useState<Landmark[][]>([]);
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantAnswer, setAssistantAnswer] = useState<string>('');
  const [assistantError, setAssistantError] = useState('');
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [validationBusy, setValidationBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const lastHistoryPoint = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    setCurrent(result);
    setOriginal(initialLandmarks ?? result?.landmarks ?? []);
    setPatientId(assignedPatientId ?? '');
    setUndoStack([]); setRedoStack([]); setSelected(null);
    setAssistantAnswer(''); setAssistantError('');
    setSaveError('');
  }, [result, initialLandmarks, assignedPatientId]);

  const currentLandmarks = current?.landmarks;
  const currentWidth = current?.image.width;
  const currentHeight = current?.image.height;
  useEffect(() => {
    if (!currentLandmarks || currentWidth == null || currentHeight == null) return;
    const timer = window.setTimeout(async () => {
      setValidationBusy(true);
      try {
        const computed = await validateReview(currentLandmarks, currentWidth, currentHeight);
        setCurrent((value) => value ? { ...value, ...computed } : value);
      } catch { /* Keep last known server values visible if the review endpoint is temporarily unavailable. */ }
      finally { setValidationBusy(false); }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [currentLandmarks, currentWidth, currentHeight]);

  const changedIds = useMemo(() => new Set(current?.landmarks.filter((point) => {
    const base = original.find((item) => item.id === point.id);
    return base && (Math.round(base.x) !== Math.round(point.x) || Math.round(base.y) !== Math.round(point.y));
  }).map((point) => point.id) ?? []), [current?.landmarks, original]);

  const updateLandmark = (id: number, x: number, y: number) => {
    setCurrent((value) => {
      if (!value) return value;
      const before = value.landmarks.find((point) => point.id === id);
      if (!before || Math.hypot(before.x - x, before.y - y) < 1.6) return value;
      const prior = lastHistoryPoint.current;
      if (!prior || prior.id !== id || Math.hypot(prior.x - before.x, prior.y - before.y) > 4) {
        setUndoStack((stack) => [...stack.slice(-79), value.landmarks]);
        setRedoStack([]);
      }
      lastHistoryPoint.current = { id, x, y };
      return { ...value, landmarks: value.landmarks.map((point) => point.id === id ? { ...point, x, y } : point) };
    });
  };
  const undo = () => {
    if (!current || undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((stack) => [...stack, current.landmarks]);
    setUndoStack((stack) => stack.slice(0, -1));
    setCurrent({ ...current, landmarks: previous });
  };
  const redo = () => {
    if (!current || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((stack) => [...stack, current.landmarks]);
    setRedoStack((stack) => stack.slice(0, -1));
    setCurrent({ ...current, landmarks: next });
  };
  const reset = () => {
    if (!current || changedIds.size === 0) return;
    setUndoStack((stack) => [...stack, current.landmarks]); setRedoStack([]);
    setCurrent({ ...current, landmarks: original });
  };
  const submitQuestion = async (question: string) => {
    if (!current) return;
    if (!recordId) { setAssistantError('Save this analysis first so the assistant can cite its stored measurements and checks.'); return; }
    setAssistantBusy(true); setAssistantError('');
    try {
      const response = await askAnalysisAssistant(recordId, question);
      setAssistantAnswer(response.response.summary);
      setAssistantInput('');
    } catch (error) { setAssistantError(error instanceof Error ? error.message : 'Assistant request failed.'); }
    finally { setAssistantBusy(false); }
  };
  const saveCurrent = async () => {
    if (!current) return;
    setSaveError('');
    try { await onSave(current, original, patientId || null, recordId); }
    catch (error) { setSaveError(error instanceof Error ? error.message : 'The analysis could not be saved.'); }
  };

  if (!current && processingImage) return <ProcessingAnalysis image={processingImage} isProcessing={isProcessing} error={processingError} resultReady={Boolean(result)} onRetry={onRetryProcessing} onBack={onNewAnalysis}/>;
  if (!current) return <div className="px-4 py-12 sm:px-8"><div className="app-surface mx-auto max-w-2xl rounded-2xl p-12 text-center"><Activity className="mx-auto h-12 w-12 text-[#a99bff]"/><h1 className="mt-5 text-3xl font-semibold text-white">No study to review</h1><p className="mt-2 text-base text-[#c4bfd2]">Start a new analysis to review landmarks and measurements.</p><button onClick={onNewAnalysis} className="mt-6 rounded-lg bg-[#7965df] px-5 py-3 text-base font-semibold text-white">Start a new analysis</button></div></div>;

  const reportUrl = recordId ? `/api/analyses/${encodeURIComponent(recordId)}/report?print=1` : undefined;
  return <div className="min-w-0 px-3 py-4 sm:px-6 sm:py-5 xl:px-8 space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0"><button onClick={onNewAnalysis} className="mb-2 inline-flex items-center gap-2 text-sm font-medium text-[#c8bdff]"><ArrowLeft className="h-4 w-4"/>Back to studies</button><h1 className="max-w-full break-words text-2xl font-semibold tracking-tight text-[#f4f0ff] sm:max-w-[60vw] sm:text-4xl">{current.image.filename}</h1><p className="mt-1 break-words text-sm text-[#b4aec5]">{current.image.width} × {current.image.height} px · {recordId ? `Study ${recordId}` : 'Unsaved study'}</p></div>
       <div className="flex min-w-0 flex-wrap items-center gap-2"><label className="flex min-w-0 items-center gap-2 rounded-lg border border-[#39334b] bg-[#191724] px-3 py-2.5 text-sm text-[#d0cada]">Patient<select aria-label="Assign patient" value={patientId} onChange={(e)=>setPatientId(e.target.value)} className="patient-select max-w-44 rounded-md bg-[#191724] px-1 py-1 text-[#f3efff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b6aaff]"><option value="">Unassigned study</option>{patients.map((patient)=><option key={patient.id} value={patient.id}>{patient.id} · {patient.name}</option>)}</select></label><button onClick={()=>void saveCurrent()} disabled={isSaving || current.validation.warnings.some((warning)=>warning.severity==='error')} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#7965df] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><Save className="h-5 w-5"/>{isSaving?'Saving…':recordId?'Save corrections':'Save study'}</button>{reportUrl&&<a href={reportUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#39334b] bg-[#191724] px-4 py-3 text-sm font-semibold text-[#e1dbed]"><Download className="h-5 w-5"/>Export PDF</a>}</div>
    </div>
     {saveError&&<p role="alert" className="rounded-lg border border-[#693640] bg-[#382329] px-3 py-2 text-[10px] text-[#ffb5c1]">{saveError}</p>}

    <div className="flex gap-2 border-b border-[#302b40]" role="tablist" aria-label="Study review sections">{(['Landmarks','Measurements','Interpretation'] as View[]).map((tab)=><button role="tab" aria-selected={view===tab} key={tab} onClick={()=>setView(tab)} className={`border-b-2 px-5 py-3 text-base font-semibold transition-colors ${view===tab?'border-[#a99bff] text-[#c3b7ff]':'border-transparent text-[#b4aec5] hover:text-[#f4f0ff]'}`}>{tab==='Measurements'?'Measurements & checks':tab}</button>)}</div>

    {view==='Landmarks'&&<>
      <div className="stagger-grid grid grid-cols-2 xl:grid-cols-3 gap-3">{[
        ['Landmarks identified', `${current.landmarks.length} / 29`], ['Points corrected', String(changedIds.size)], ['Items to review', String(current.validation.warning_count)],
      ].map(([label,value])=><div key={label} className="rounded-xl border border-[#302b40] bg-[#191724] px-4 py-3"><p className="text-[9px] text-[#928ba5]">{label}</p><p className="mt-1 text-base font-semibold text-[#f0ecfa]">{value}</p></div>)}</div>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,.8fr)] gap-3 items-stretch">
        <div className="min-w-0"><div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-t-xl border border-[#302b40] bg-[#191724] px-3 py-2.5"><div className="flex items-center gap-2"><button onClick={()=>setReviewMode((value)=>!value)} aria-pressed={reviewMode} className={`rounded-md px-3 py-2 text-sm font-semibold ${reviewMode?'bg-[#3b2c4e] text-[#e2ceff]':'bg-[#242132] text-[#d0cada]'}`}>{reviewMode?'Correction enabled':'Enable correction'}</button><button onClick={undo} disabled={!undoStack.length} title="Undo correction" aria-label="Undo correction" className="rounded-md border border-[#39334b] p-2 text-[#d2c9e3] disabled:opacity-40"><Undo2 className="h-5 w-5"/></button><button onClick={redo} disabled={!redoStack.length} title="Redo correction" aria-label="Redo correction" className="rounded-md border border-[#39334b] p-2 text-[#d2c9e3] disabled:opacity-40"><Redo2 className="h-5 w-5"/></button><button onClick={reset} disabled={!changedIds.size} className="inline-flex items-center gap-1.5 rounded-md border border-[#39334b] px-3 py-2 text-sm text-[#d2c9e3] disabled:opacity-40"><RotateCcw className="h-4 w-4"/>Reset</button></div><div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#b4aec5]"><span>Select a point · drag to correct · use viewer controls to zoom</span><span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#f0b768]"/>Review placement</span></div></div>
          <ImageViewer imageUrl={current.image.url} landmarks={current.landmarks} selectedLandmarkId={selected} onSelectLandmark={setSelected} onUpdateLandmark={reviewMode?updateLandmark:undefined} imageWidth={current.image.width} imageHeight={current.image.height}/>
        </div>
        <div className="min-h-[420px]"><LandmarkList landmarks={current.landmarks.map((point)=>({...point, manually_corrected:changedIds.has(point.id)}))} selectedLandmarkId={selected} onSelectLandmark={setSelected}/></div>
      </div>
      <ValidationPanel warnings={current.validation.warnings} validationBusy={validationBusy}/>
    </>}

    {view==='Measurements'&&<div className="grid xl:grid-cols-[1.1fr_.9fr] gap-3"><section className="rounded-xl border border-[#302b40] bg-[#191724] p-4"><div className="flex items-center justify-between"><div><h2 className="text-sm font-semibold text-[#f2eefb]">Geometric estimates</h2><p className="mt-1 text-[10px] text-[#928ba5]">Computed directly from current landmark coordinates</p></div><span className="rounded-md border border-[#6a542f] bg-[#302619] px-2 py-1 text-[9px] text-[#f2bc69]">Research only</span></div><div className="mt-4 divide-y divide-[#302b40]">{Object.entries(current.measurements.metrics).map(([name,value])=><div key={name} className="flex items-center justify-between py-3"><div><p className="text-xs font-semibold text-[#ebe6f6]">{name}</p><p className="mt-1 text-[9px] text-[#928ba5]">{measurementDescription[name] ?? 'Derived from detected points'}</p></div><span className="font-mono text-sm text-[#c4b8ff]">{value == null?'Not available':`${value.toFixed(1)}°`}</span></div>)}</div><p className="mt-4 rounded-lg bg-[#211e2d] p-3 text-[10px] leading-relaxed text-[#aaa4c0]">{current.measurements.status} {current.measurements.coordinate_basis}</p></section><ValidationPanel warnings={current.validation.warnings} validationBusy={validationBusy}/></div>}

    {view==='Interpretation'&&<div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-3"><section className="rounded-xl border border-[#302b40] bg-[#191724] p-5"><div className="flex items-center gap-3"><MessageCircle className="h-6 w-6 text-[#ac9eff]"/><h2 className="text-xl font-semibold text-white">Study interpretation</h2></div><p className="mt-2 text-base leading-relaxed text-[#b4aec5]">Ask about the measurements and review findings recorded for this study.</p>{assistantAnswer&&<div className="mt-5 rounded-xl border border-[#403858] bg-[#211e2d] p-4"><p className="text-base leading-relaxed text-[#ece7f6]">{assistantAnswer}</p><p className="mt-3 border-t border-[#39334b] pt-3 text-sm leading-relaxed text-[#c4bfd2]">Use as a review aid. Confirm image, landmarks, and measurement protocol with a qualified clinician.</p></div>}{assistantError&&<p role="alert" className="mt-3 rounded-lg bg-[#382329] p-3 text-base text-[#ff9caa]">{assistantError}</p>}<div className="mt-5 flex flex-wrap gap-2">{['Summarize the facial structure estimates','Explain the ANB estimate','Which points need review?'].map((question)=><button key={question} onClick={()=>submitQuestion(question)} disabled={assistantBusy} className="rounded-xl border border-[#39334b] bg-[#211e2d] px-4 py-3 text-sm text-[#ded8ec] hover:border-[#695aa1] disabled:opacity-50">{question}</button>)}</div><form className="mt-4 flex gap-2" onSubmit={(e)=>{e.preventDefault(); if(assistantInput.trim()) void submitQuestion(assistantInput.trim());}}><input aria-label="Ask about this analysis" value={assistantInput} onChange={(e)=>setAssistantInput(e.target.value)} placeholder="Ask about measurements or review findings…" className="min-w-0 flex-1 rounded-lg border border-[#39334b] bg-[#12111a] px-4 py-3 text-base text-white"/><button disabled={assistantBusy} className="rounded-lg bg-[#7965df] px-5 text-base font-semibold text-white disabled:opacity-50">{assistantBusy?'Reviewing…':'Ask'}</button></form></section><div className="space-y-3"><section className="rounded-xl border border-[#302b40] bg-[#191724] p-4"><h3 className="text-base font-semibold text-[#f0ecfa]">Study measurements</h3><div className="mt-3 space-y-2">{Object.entries(current.measurements.metrics).map(([key,value])=><div key={key} className="flex justify-between text-sm"><span className="text-[#c4bfd2]">{key}</span><span className="text-[#d7ceff]">{value==null?'—':`${value.toFixed(1)}°`}</span></div>)}</div></section><ValidationPanel warnings={current.validation.warnings} validationBusy={validationBusy}/></div></div>}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#302b40] pt-3 text-sm text-[#b4aec5]"><span><Eye className="mr-2 inline h-4 w-4"/>Landmark positions are shown on the source image.</span><span>Confirm measurements and landmark placement before clinical use.</span></div>
  </div>;
};

const measurementDescription: Record<string,string> = { SNA:'Sella · Nasion · A-point', SNB:'Sella · Nasion · B-point', ANB:'SNA minus SNB', FMA:'Frankfort plane · mandibular plane' };

const ProcessingAnalysis: React.FC<{image:AnalysisImageMeta;isProcessing:boolean;error:string;resultReady:boolean;onRetry:()=>void;onBack:()=>void}> = ({image,isProcessing,error,resultReady,onRetry,onBack}) => {
  const failed=Boolean(error);
  const title=failed?'Analysis could not be completed':resultReady?'Preparing landmark review':'Scanning image';
  return <div className="space-y-4 px-4 py-5 sm:px-6 xl:px-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0"><button onClick={onBack} className="mb-2 inline-flex items-center gap-2 text-sm font-medium text-[#c8bdff] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#b9adff]"><ArrowLeft className="h-4 w-4"/>Back to image selection</button><h1 className="max-w-[70vw] truncate text-2xl font-semibold tracking-tight text-[#f4f0ff] sm:text-3xl">{image.filename}</h1><p className="mt-1 text-sm text-[#c4bfd2]">{failed?'Your image is still here. Retry the scan or choose another image.':'Image preview · landmark review will open automatically when ready.'}</p></div>
      <span role="status" aria-live="polite" className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${failed?'border-[#73582f] bg-[#352a1b] text-[#f2bc69]':'border-[#554a75] bg-[#211c31] text-[#ded8ff]'}`}>{failed?<AlertTriangle className="h-4 w-4"/>:isProcessing?<Loader2 className="h-4 w-4 animate-spin"/>:<Activity className="h-4 w-4"/>}{title}</span>
    </header>
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="surface-card min-w-0 overflow-hidden rounded-2xl border border-[#39334b]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#302b40] bg-[#12111a] px-4 py-3"><span className="inline-flex items-center gap-2 text-sm font-semibold tracking-wide text-[#c4bfd2]"><Activity className="h-4 w-4 text-[#b9adff]"/>IMAGE VIEWER</span><span className="inline-flex items-center gap-2 text-sm font-medium text-[#ded8ff]">{isProcessing&&<Loader2 className="h-4 w-4 animate-spin"/>}{failed?'Scan paused':resultReady?'Review ready':'Scanning'}</span></div>
        <div className="relative flex min-h-[clamp(420px,64vh,780px)] items-center justify-center overflow-hidden bg-[#05070b] sm:min-h-[clamp(480px,68vh,820px)]">
          <img src={image.url} alt="Cephalometric X-ray preview" className="absolute inset-0 h-full w-full select-none object-contain p-3 sm:p-6" draggable={false}/>
          {isProcessing&&<div aria-hidden="true" className="scan-sweep pointer-events-none absolute left-3 right-3 z-10 h-1 rounded-full bg-[#c8bdff] shadow-[0_0_22px_8px_rgba(169,155,255,.65)] sm:left-6 sm:right-6"/>}
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-white/10 bg-[#100e18]/90 px-3 py-2 text-sm font-medium text-[#f0ecfa] backdrop-blur sm:bottom-5 sm:left-5">Image preview</div>
          {isProcessing&&<div className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-2 rounded-lg border border-[#6755a5] bg-[#171323]/95 px-3 py-2 text-sm font-semibold text-[#ded8ff] sm:right-5 sm:top-5"><Loader2 className="h-4 w-4 animate-spin"/>Processing</div>}
        </div>
      </section>
      <aside className="flex flex-col gap-4">
        <section className="app-surface rounded-2xl p-5 sm:p-6"><div className="flex items-center gap-3"><span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${failed?'bg-[#352a1b] text-[#f2bc69]':'bg-[#30294b] text-[#c8bdff]'}`}>{failed?<AlertTriangle className="h-6 w-6"/>:isProcessing?<Loader2 className="h-6 w-6 animate-spin"/>:<Activity className="h-6 w-6"/>}</span><div><p className="text-sm text-[#b4aec5]">Analysis status</p><h2 className="mt-0.5 text-xl font-semibold text-[#f3efff]">{title}</h2></div></div>
          <p className="mt-5 text-base leading-7 text-[#c4bfd2]">{failed?error:resultReady?'Detection is complete. Opening the landmark review now.':'Your X-ray is being processed. Keep this image in view; the landmark review opens automatically when the scan finishes.'}</p>
          {isProcessing&&<div className="mt-5 overflow-hidden rounded-full bg-[#302b40]" aria-hidden="true"><div className="h-2 w-1/3 animate-scan rounded-full bg-[#c8bdff]"/></div>}
          {failed&&<button onClick={onRetry} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#7965df] px-4 text-base font-semibold text-white transition hover:bg-[#8a78ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8bdff]"><RotateCcw className="h-4 w-4"/>Retry scan</button>}
        </section>
      </aside>
    </div>
  </div>;
};

const ValidationPanel: React.FC<{warnings:AnalysisResult['validation']['warnings'];validationBusy:boolean}> = ({warnings,validationBusy}) => <section className="rounded-xl border border-[#302b40] bg-[#191724] p-4"><div className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold text-[#f0ecfa]"><ShieldCheck className="h-5 w-5 text-[#a99bff]"/>Landmark quality checks</h2><span className="text-sm text-[#b4aec5]">{validationBusy?'Checking…':`${warnings.length} item${warnings.length===1?'':'s'}`}</span></div><p className="mt-1 text-sm text-[#b4aec5]">Flags include points outside the image, close overlaps, or missing landmarks.</p><div className="mt-3 space-y-2">{warnings.length?warnings.map((warning)=><div key={warning.code} className="flex gap-3 rounded-lg border border-[#493a29] bg-[#2b241d] p-3"><AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-[#f2bc69]"/><p className="text-base leading-relaxed text-[#e4d2af]">{warning.code==='LOW_CONFIDENCE'?`Review landmark placement on the image for point${warning.landmark_ids.length===1?'':'s'} ${warning.landmark_ids.join(', ')}.`:warning.message}</p></div>):<div className="flex gap-3 rounded-lg border border-[#285145] bg-[#192a28] p-3"><Check className="h-5 w-5 text-[#53d6b0]"/><p className="text-base text-[#bbd9cf]">No geometric flags. Confirm landmark placement on the image.</p></div>}</div></section>;
