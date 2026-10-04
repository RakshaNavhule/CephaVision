import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { Login } from './pages/Login';
import { Home } from './pages/Home';
import { NewAnalysis } from './pages/NewAnalysis';
import { Analysis } from './pages/Analysis';
import { Patients } from './pages/Patients';
import { Records } from './pages/Records';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';
import { Help } from './pages/Help';
import { InterpretationChat } from './components/InterpretationChat';
import { readWorkspaceSettings } from './services/workspaceSettings';
import { analyzeImage, createAccount, createPatient, fetchAnalyses, fetchAnalysis, fetchAuthConfig, fetchAuthSession, fetchPatients, signInWithGoogle, signInWithPassword, signOut as signOutApi, saveAnalysis as persistAnalysis, updateAnalysis as persistCorrection, updatePatient } from './services/api';
import type { AnalysisImageMeta, AnalysisResult, AuthUser, Landmark, PatientRecord, SavedAnalysis } from './services/api';
import type { AppTab } from './types';

const destinations: Array<{id:AppTab;label:string}> = [
  {id:'home',label:'Home'},{id:'new-analysis',label:'New Analysis'},{id:'patients',label:'Patients'},
  {id:'records',label:'Studies'},{id:'reports',label:'Reports'},
  {id:'settings',label:'Settings'},{id:'help',label:'Help'},
];

function asResult(saved:SavedAnalysis):AnalysisResult {
  return {image:saved.image,landmarks:saved.landmarks,model:saved.model,measurements:saved.measurements,validation:saved.validation,processing_steps:saved.processing_steps??['Loaded from local persistent record']};
}

interface AnalysisRequest { file: File; previewUrl: string; filename: string; }

export default function App() {
  const [authenticated,setAuthenticated]=useState(false);const [authLoading,setAuthLoading]=useState(true);const [googleClientId,setGoogleClientId]=useState<string|null>(null);const [registrationEnabled,setRegistrationEnabled]=useState(true);
  const [activeTab,setActiveTab]=useState<AppTab>('home');
  const [analysisResult,setAnalysisResult]=useState<AnalysisResult|null>(null);const [analysisId,setAnalysisId]=useState<string|null>(null);
  const [processingImage,setProcessingImage]=useState<AnalysisImageMeta|null>(null);const [isAnalyzing,setIsAnalyzing]=useState(false);const [analysisError,setAnalysisError]=useState('');
  const analysisRequest=useRef<AnalysisRequest|null>(null);const analysisRun=useRef(0);
  const [originalLandmarks,setOriginalLandmarks]=useState<Landmark[]>([]);const [analysisPatientId,setAnalysisPatientId]=useState<string|null>(null);
  const [patients,setPatients]=useState<PatientRecord[]>([]);const [analyses,setAnalyses]=useState<SavedAnalysis[]>([]);
  const [patientStudyFilter,setPatientStudyFilter]=useState<{id:string;name:string}|null>(null);
  const [isSaving,setIsSaving]=useState(false);const [loadError,setLoadError]=useState('');
  const [query,setQuery]=useState('');const [profileOpen,setProfileOpen]=useState(false);
  const [chatOpen,setChatOpen]=useState(false);
  const [profileName,setProfileName]=useState(()=>readWorkspaceSettings().profileName);

  useEffect(()=>{
    let active=true;
    void Promise.all([fetchAuthSession(),fetchAuthConfig()]).then(([user,config])=>{
      if(!active)return;
      setGoogleClientId(config.google_client_id);
      setRegistrationEnabled(config.registration_enabled);
      if(user){setAuthenticated(true);setProfileName(user.name);}
    }).catch(()=>{if(active)setLoadError('The account service is unavailable. Make sure the CephaVision backend is running, then refresh this page.');})
      .finally(()=>{if(active)setAuthLoading(false);});
    return ()=>{active=false;};
  },[]);

  const refreshWorkspace=async()=>{
    try { const [nextPatients,nextAnalyses]=await Promise.all([fetchPatients(),fetchAnalyses()]);setPatients(nextPatients);setAnalyses(nextAnalyses);setLoadError(''); }
    catch(error){setLoadError(error instanceof Error?error.message:'Could not load local workspace records.');}
  };
  useEffect(()=>{if(authenticated)void refreshWorkspace();},[authenticated]);
  useEffect(()=>{
    const settings = readWorkspaceSettings();
    document.documentElement.dataset.density = settings.compactTables ? 'compact' : 'comfortable';
    const sync = (event:Event) => setProfileName((event as CustomEvent<{profileName:string}>).detail.profileName);
    window.addEventListener('cephavision-settings-updated', sync);
    return ()=>window.removeEventListener('cephavision-settings-updated', sync);
  },[]);
  useEffect(()=>{setQuery('');setProfileOpen(false);window.scrollTo(0,0);},[activeTab]);

  const matches=useMemo(()=>query.trim()?destinations.filter(item=>item.label.toLowerCase().includes(query.toLowerCase())):[],[query]);
  const matchingPatients=useMemo(()=>query.trim()?patients.filter(item=>(item.name+' '+item.id).toLowerCase().includes(query.toLowerCase())).slice(0,4):[],[patients,query]);
  const matchingAnalyses=useMemo(()=>query.trim()?analyses.filter(item=>(item.id+' '+item.image.filename).toLowerCase().includes(query.toLowerCase())).slice(0,4):[],[analyses,query]);
  const pageTitles:Record<AppTab,string>={home:'Home','new-analysis':'New analysis',analysis:'Analysis review',patients:'Patients',records:'Studies',reports:'Reports',settings:'Settings',help:'Help'};
  const finishAuth=(user:AuthUser)=>{setPatients([]);setAnalyses([]);setAnalysisResult(null);setAnalysisId(null);setProcessingImage(null);setOriginalLandmarks([]);setAnalysisPatientId(null);setPatientStudyFilter(null);setActiveTab('home');setChatOpen(false);setQuery('');setProfileName(user.name);setAuthenticated(true);setLoadError('');};
  const login=async(email:string,password:string)=>{finishAuth(await signInWithPassword(email,password));};
  const register=async(name:string,email:string,password:string)=>{finishAuth(await createAccount(name,email,password));};
  const loginGoogle=async(credential:string)=>{finishAuth(await signInWithGoogle(credential));};

  const runImageAnalysis=async(request:AnalysisRequest)=>{
    const runId=++analysisRun.current;const startedAt=Date.now();setIsAnalyzing(true);setAnalysisError('');
    try{
      const result=await analyzeImage(request.file);
      const scanVisibleFor=Date.now()-startedAt;
      if(scanVisibleFor<2200)await new Promise(resolve=>window.setTimeout(resolve,2200-scanVisibleFor));
      if(runId!==analysisRun.current)return;
      if(request.previewUrl.startsWith('blob:'))URL.revokeObjectURL(request.previewUrl);
      analysisRequest.current=null;setProcessingImage(result.image);setAnalysisResult(result);setAnalysisId(null);setOriginalLandmarks(result.landmarks);setAnalysisPatientId(null);setIsAnalyzing(false);
    }catch(error){
      if(runId!==analysisRun.current)return;
      setAnalysisError(error instanceof Error?error.message:'Image analysis could not be completed.');setIsAnalyzing(false);
    }
  };
  const beginImageAnalysis=(file:File)=>{
    const previewUrl=URL.createObjectURL(file);
    const request={file,previewUrl,filename:file.name};
    analysisRequest.current=request;setProcessingImage({filename:request.filename,width:0,height:0,size_bytes:file.size,url:previewUrl});
    setAnalysisResult(null);setAnalysisId(null);setOriginalLandmarks([]);setAnalysisPatientId(null);setAnalysisError('');setActiveTab('analysis');void runImageAnalysis(request);
  };
  const retryImageAnalysis=()=>{if(analysisRequest.current)void runImageAnalysis(analysisRequest.current);};
  const returnToUpload=()=>{
    analysisRun.current+=1;
    const previewUrl=analysisRequest.current?.previewUrl;
    if(previewUrl?.startsWith('blob:'))URL.revokeObjectURL(previewUrl);
    analysisRequest.current=null;setProcessingImage(null);setIsAnalyzing(false);setAnalysisError('');setAnalysisResult(null);setAnalysisId(null);setActiveTab('new-analysis');
  };
  const openSavedAnalysis=async(id:string)=>{
    try{const saved=await fetchAnalysis(id);setProcessingImage(null);setAnalysisError('');setIsAnalyzing(false);setAnalysisResult(asResult(saved));setAnalysisId(saved.id);setOriginalLandmarks(saved.original_landmarks?.length?saved.original_landmarks:saved.landmarks);setAnalysisPatientId(saved.patient_id);setActiveTab('analysis');}
    catch(error){setLoadError(error instanceof Error?error.message:'Could not open the saved study.');}
  };
  const saveCurrentAnalysis=async(current:AnalysisResult,original:Landmark[],patientId:string|null,recordId:string|null)=>{
    setIsSaving(true);setLoadError('');
    try{
      const saved=recordId?await persistCorrection(recordId,current,patientId):await persistAnalysis(current,original,patientId);
      setAnalysisId(saved.id);setAnalysisResult({...asResult(saved),processing_steps:current.processing_steps});
      setOriginalLandmarks(saved.original_landmarks?.length?saved.original_landmarks:original);setAnalysisPatientId(saved.patient_id);
      await refreshWorkspace();
    }catch(error){setLoadError(error instanceof Error?error.message:'Analysis could not be saved.');throw error;}
    finally{setIsSaving(false);}
  };
  const addPatient=async(input:Pick<PatientRecord,'name'|'age'|'gender'>)=>{const patient=await createPatient(input);setPatients((items)=>[patient,...items]);};
  const editPatient=async(id:string,input:Pick<PatientRecord,'name'|'age'|'gender'>)=>{const patient=await updatePatient(id,input);setPatients((items)=>items.map(item=>item.id===id?patient:item));};
  const viewAllStudies=()=>{setPatientStudyFilter(null);setActiveTab('records');};
  const viewPatientStudies=(id:string,name:string)=>{setPatientStudyFilter({id,name});setActiveTab('records');};
  const signOut=()=>{void signOutApi().catch(()=>undefined).finally(()=>{setAuthenticated(false);setProfileOpen(false);setPatients([]);setAnalyses([]);setAnalysisResult(null);setAnalysisId(null);setProcessingImage(null);setOriginalLandmarks([]);setAnalysisPatientId(null);setPatientStudyFilter(null);setChatOpen(false);setQuery('');});};

  if(authLoading)return <main className="grid min-h-screen place-items-center bg-[#100e18] text-[#f3efff]"><p className="text-base text-[#c4bfd2]">Opening your local workspace…</p></main>;
  if(!authenticated)return <><Login googleClientId={googleClientId} registrationEnabled={registrationEnabled} onLogin={login} onCreateAccount={register} onGoogleCredential={loginGoogle}/>{loadError&&<p role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 rounded-lg border border-[#73582f] bg-[#352a1b] px-4 py-3 text-sm text-[#f2bc69]">{loadError}</p>}</>;
  const initials=profileName.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()??'').join('')||'RN';
  return <><div className="workspace-grid min-h-screen bg-[#100e18] text-[#f3efff] flex flex-col lg:flex-row">
    <Navbar activeTab={activeTab} setActiveTab={(tab)=>{if(tab==='records')setPatientStudyFilter(null);setActiveTab(tab);}} profileName={profileName} onSignOut={signOut}/>
    <div className="min-w-0 flex-1 flex flex-col">
      <header className="hidden lg:flex h-[68px] items-center justify-between border-b border-[#302b40] bg-[#100e18]/95 px-6">
        <div className="flex min-w-0 items-center gap-6"><div className="shrink-0"><p className="text-[10px] uppercase tracking-[.17em] text-[#b4acc5]">CephaVision</p><p className="mt-0.5 text-base font-medium text-[#eee9f7]">{pageTitles[activeTab]}</p></div>
          <div className="relative hidden xl:block"><div className="flex w-[380px] items-center gap-2 rounded-lg border border-[#302b40] bg-[#191724] px-3 py-2.5 text-sm text-[#aaa4c0]"><Search className="h-5 w-5"/><input aria-label="Search workspace" value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Search patients, studies, or pages…" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#aaa4c0]"/><kbd className="rounded border border-[#39334b] px-1.5 py-0.5 text-xs">Ctrl K</kbd></div>{query&&<div className="absolute left-0 right-0 top-12 z-30 max-h-[70vh] overflow-y-auto rounded-lg border border-[#39334b] bg-[#191724] p-2 shadow-xl">{matches.map(item=><button key={item.id} onClick={()=>{setActiveTab(item.id);setQuery('');}} className="block w-full rounded-md px-3 py-2.5 text-left text-base text-[#ddd6eb] hover:bg-[#29243b]">{item.label}<span className="float-right text-sm text-[#b4aec5]">Page</span></button>)}{matchingPatients.map(item=><button key={item.id} onClick={()=>{setActiveTab('patients');setQuery('');}} className="block w-full rounded-md px-3 py-2.5 text-left text-base text-[#ddd6eb] hover:bg-[#29243b]">{item.name}<span className="float-right text-sm text-[#b4aec5]">Patient · {item.id}</span></button>)}{matchingAnalyses.map(item=><button key={item.id} onClick={()=>{setQuery('');void openSavedAnalysis(item.id);}} className="block w-full rounded-md px-3 py-2.5 text-left text-base text-[#ddd6eb] hover:bg-[#29243b]">{item.image.filename}<span className="float-right text-sm text-[#b4aec5]">Study · {item.id}</span></button>)}{!matches.length&&!matchingPatients.length&&!matchingAnalyses.length&&<p className="px-3 py-2 text-base text-[#b4aec5]">No matching patients, studies, or pages.</p>}</div>}</div>
        </div>
        <div className="flex items-center gap-4"><span className="h-7 w-px bg-[#302b40]"/><div className="relative"><button onClick={()=>setProfileOpen(value=>!value)} aria-label={`Open ${profileName} profile`} className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-[#211e2d]"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#7965df] text-sm font-semibold text-white">{initials}</span><span className="text-left"><span className="block text-sm font-semibold text-[#f0ecfa]">{profileName}</span></span><ChevronDown className="h-4 w-4 text-[#b0aabe]"/></button>{profileOpen&&<div className="absolute right-0 top-12 z-30 w-56 rounded-lg border border-[#39334b] bg-[#191724] p-2 shadow-xl"><p className="px-3 py-2 text-sm text-[#b0aabe]">{profileName}</p><button onClick={()=>{setActiveTab('settings');setProfileOpen(false);}} className="w-full rounded-md px-3 py-2.5 text-left text-sm text-[#ded8ec] hover:bg-[#29243b]">Profile settings</button><button onClick={signOut} className="w-full rounded-md px-3 py-2.5 text-left text-sm text-[#ff9caa] hover:bg-[#382329]">Sign out</button></div>}</div></div>
      </header>
      <main className="min-w-0 flex-1">{loadError&&<div role="alert" className="mx-4 mt-4 rounded-lg border border-[#73582f] bg-[#352a1b] px-4 py-3 text-sm text-[#f2bc69]">{loadError}</div>}<div key={activeTab} className="page-enter mx-auto w-full max-w-[1680px]">
        {activeTab==='home'&&<Home analyses={analyses} onStartAnalysis={()=>setActiveTab('new-analysis')} onOpenAnalysis={openSavedAnalysis} onViewStudies={viewAllStudies} onViewAssistant={()=>setChatOpen(true)}/>}
        {activeTab==='new-analysis'&&<NewAnalysis onAnalyze={beginImageAnalysis}/>}
        {activeTab==='analysis'&&<Analysis result={analysisResult} processingImage={processingImage} isProcessing={isAnalyzing} processingError={analysisError} onRetryProcessing={retryImageAnalysis} recordId={analysisId} initialLandmarks={originalLandmarks} assignedPatientId={analysisPatientId} patients={patients} isSaving={isSaving} onNewAnalysis={returnToUpload} onSave={saveCurrentAnalysis}/>}
        {activeTab==='patients'&&<Patients patients={patients} onAddPatient={addPatient} onUpdatePatient={editPatient} onOpenStudies={viewPatientStudies}/>}
        {activeTab==='records'&&<Records analyses={analyses} onOpen={openSavedAnalysis} onStartAnalysis={()=>setActiveTab('new-analysis')} patientFilter={patientStudyFilter} onClearPatientFilter={viewAllStudies}/>}
        {activeTab==='reports'&&<Reports analyses={analyses} onStartAnalysis={()=>setActiveTab('new-analysis')}/>}
        {activeTab==='settings'&&<Settings/>}
        {activeTab==='help'&&<Help/>}
      </div></main>
    </div>
  </div><InterpretationChat open={chatOpen} onOpenChange={setChatOpen} analysisId={activeTab==='analysis'?analysisId:null}/></>;
}
