import { useEffect, useRef, useState } from 'react';
import { Bot, History, LoaderCircle, MessageCircle, Plus, Send, Trash2, X } from 'lucide-react';

type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; created_at: string };
type Conversation = { id: string; title: string; created_at: string; updated_at: string };

interface InterpretationChatProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  analysisId?: string | null;
}

function workspaceId(): string {
  const key = 'cephavision-chat-workspace-id';
  let value = window.localStorage.getItem(key);
  if (!value) {
    value = window.crypto.randomUUID();
    window.localStorage.setItem(key, value);
  }
  return value;
}

function renderAssistantText(content: string) {
  return content.split(/(\*\*[\s\S]+?\*\*)/g).map((segment, index) => {
    if (segment.startsWith('**') && segment.endsWith('**')) {
      return <strong key={index} className="font-semibold text-[#f3efff]">{segment.slice(2, -2)}</strong>;
    }
    return segment;
  });
}

export function InterpretationChat({ open, onOpenChange, analysisId }: InterpretationChatProps) {
  const [ownerId] = useState(workspaceId);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('X-Workspace-ID', ownerId);
    if (init?.body) headers.set('Content-Type', 'application/json');
    const response = await fetch(url, {
      ...init,
      headers,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || `Chat request failed (${response.status}).`);
    return data as T;
  }

  async function refreshConversations(): Promise<Conversation[]> {
    const data = await request<{ conversations: Conversation[] }>('/api/chat/conversations');
    setConversations(data.conversations);
    return data.conversations;
  }

  async function loadConversation(id: string) {
    setError('');
    try {
      const data = await request<{ messages: ChatMessage[] }>(`/api/chat/conversations/${encodeURIComponent(id)}/messages`);
      setConversationId(id);
      setMessages(data.messages);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load this conversation.');
    }
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setError('');
      try {
        const list = await refreshConversations();
        if (cancelled) return;
        const targetId = conversationId && list.some(item => item.id === conversationId) ? conversationId : list[0]?.id;
        if (targetId) await loadConversation(targetId);
        else { setConversationId(null); setMessages([]); }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not connect to the assistant.');
      }
    })();
    return () => { cancelled = true; };
    // Opening the popover restores the current or most recent saved thread.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onOpenChange(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  async function startNewConversation() {
    if (busy) return;
    setConversationId(null); setMessages([]); setError(''); setHistoryOpen(false);
    inputRef.current?.focus();
  }

  async function removeConversation(id: string) {
    try {
      await request(`/api/chat/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const remaining = await refreshConversations();
      if (conversationId === id) {
        if (remaining[0]) await loadConversation(remaining[0].id);
        else { setConversationId(null); setMessages([]); }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete this conversation.');
    }
  }

  async function sendMessage(value = draft) {
    const content = value.trim();
    if (!content || busy) return;
    setDraft(''); setError(''); setBusy(true);
    const optimisticUser: ChatMessage = { id: `pending-${Date.now()}`, role: 'user', content, created_at: new Date().toISOString() };
    const optimisticAssistant: ChatMessage = { id: `reply-${Date.now()}`, role: 'assistant', content: 'Thinking…', created_at: new Date().toISOString() };
    setMessages(current => [...current, optimisticUser, optimisticAssistant]);
    let newConversationId: string | null = null;
    try {
      let targetId = conversationId;
      if (!targetId) {
        const created = await request<{ conversation: Conversation }>('/api/chat/conversations', { method: 'POST', body: '{}' });
        targetId = created.conversation.id;
        newConversationId = targetId;
        setConversationId(targetId);
      }
      const data = await request<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(
        `/api/chat/conversations/${encodeURIComponent(targetId)}/messages`,
        { method: 'POST', body: JSON.stringify({ message: content, analysis_id: analysisId || undefined }) },
      );
      setMessages(current => [...current.slice(0, -2), data.userMessage, data.assistantMessage]);
      await refreshConversations();
    } catch (cause) {
      if (newConversationId) {
        try { await request(`/api/chat/conversations/${encodeURIComponent(newConversationId)}`, { method: 'DELETE' }); } catch { /* Keep the request error visible. */ }
        setConversationId(null);
      }
      setMessages(current => current.slice(0, -1));
      setError(cause instanceof Error ? cause.message : 'The assistant could not answer. Try again.');
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return <>
    <button
      type="button"
      onClick={() => onOpenChange(!open)}
      aria-label={open ? 'Close Interpretation assistant' : 'Open Interpretation assistant'}
      aria-expanded={open}
      className="fixed bottom-6 right-6 z-[80] inline-flex h-14 items-center gap-3 rounded-full border border-[#7566ae] bg-[#30294b] px-4 text-[#eee9ff] shadow-[0_12px_38px_rgba(0,0,0,.42)] transition-colors hover:bg-[#413765] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c2b6ff]"
    ><span className="text-sm font-semibold">Ask AI</span><MessageCircle className="h-7 w-7 text-[#d1c7ff]"/><span className="sr-only">Interpretation assistant</span></button>

    {open && <section role="dialog" aria-label="Interpretation assistant" aria-modal="false" className="fixed bottom-[94px] right-6 z-[80] flex h-[min(680px,calc(100dvh-120px))] w-[min(440px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-[#423a58] bg-[#15131e] shadow-[0_24px_90px_rgba(0,0,0,.6)]">
      <header className="flex min-h-[68px] items-center justify-between gap-3 border-b border-[#39334b] bg-[#191724] px-4 py-3">
        <div className="flex min-w-0 items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#30294b] text-[#b9adff]"><Bot className="h-6 w-6"/></span><div className="min-w-0"><h2 className="truncate text-sm font-semibold text-[#f3efff]">Interpretation assistant</h2><p className="text-xs text-[#aaa4c0]">Patient and study records</p></div></div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" disabled={busy} onClick={() => void startNewConversation()} aria-label="New chat" title="New chat" className="grid h-9 w-9 place-items-center rounded-lg text-[#c4bfd2] hover:bg-[#29243b] disabled:opacity-50"><Plus className="h-5 w-5"/></button>
          <button type="button" onClick={async () => { const next = !historyOpen; setHistoryOpen(next); if (next) { try { await refreshConversations(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load history.'); } } }} aria-label="Chat history" aria-pressed={historyOpen} title="Chat history" className={`grid h-9 w-9 place-items-center rounded-lg ${historyOpen ? 'bg-[#30294b] text-[#c8bdff]' : 'text-[#c4bfd2] hover:bg-[#29243b]'}`}><History className="h-5 w-5"/></button>
          <button type="button" onClick={() => onOpenChange(false)} aria-label="Close assistant" title="Close" className="grid h-9 w-9 place-items-center rounded-lg text-[#c4bfd2] hover:bg-[#29243b]"><X className="h-5 w-5"/></button>
        </div>
      </header>

      {historyOpen && <div className="max-h-48 shrink-0 overflow-y-auto border-b border-[#39334b] bg-[#12111a] p-2" aria-label="Saved conversations">
        {conversations.length === 0 ? <p className="px-3 py-4 text-sm text-[#aaa4c0]">Your saved conversations will appear here.</p> : conversations.map(item => <div key={item.id} className={`group flex items-center gap-1 rounded-lg ${conversationId === item.id ? 'bg-[#29243b]' : 'hover:bg-[#211e2d]'}`}>
          <button type="button" disabled={busy} onClick={() => { void loadConversation(item.id); setHistoryOpen(false); }} className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm text-[#e4def1] disabled:opacity-50" title={item.title}>{item.title}<span className="mt-0.5 block text-xs text-[#938ca8]">{new Date(item.updated_at).toLocaleString()}</span></button>
          <button type="button" disabled={busy} onClick={() => void removeConversation(item.id)} aria-label={`Delete conversation ${item.title}`} title="Delete conversation" className="mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-md text-[#938ca8] opacity-70 hover:bg-[#382329] hover:text-[#ff9caa] disabled:opacity-30"><Trash2 className="h-4 w-4"/></button>
        </div>)}</div>}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 && <div className="flex min-h-full flex-col justify-center py-4">
          <h3 className="text-xl font-medium tracking-tight text-[#f3efff]">What would you like to review?</h3>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#b4aec5]">Ask across saved patients and studies. Answers use recorded measurements, landmarks, and review flags.</p>
          <div className="mt-5 space-y-2">
            {['Find a patient by name or ID', 'Which studies have review flags?', '/help'].map(prompt => <button key={prompt} type="button" disabled={busy} onClick={() => void sendMessage(prompt)} className="block w-full rounded-xl border border-[#39334b] bg-[#191724] px-3.5 py-3 text-left text-sm text-[#ded8ec] hover:border-[#695aa1] disabled:opacity-50">{prompt}</button>)}
          </div>
        </div>}
        <div className="space-y-3">
          {messages.map((message, index) => <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-3 text-sm leading-relaxed ${message.role === 'user' ? 'rounded-br-md bg-[#30294b] text-[#f1edff]' : 'rounded-bl-md border border-[#39334b] bg-[#1b1925] text-[#e3deeb]'}`}>
              {message.content === 'Thinking…' && index === messages.length - 1 ? <span className="inline-flex items-center gap-2 text-[#b4aec5]"><LoaderCircle className="h-4 w-4 animate-spin"/>Thinking…</span> : message.role === 'assistant' ? renderAssistantText(message.content) : message.content}
            </div>
          </div>)}
          <div ref={bottomRef}/>
        </div>
      </div>

      {error && <p role="alert" className="mx-3 mb-2 rounded-lg border border-[#73582f] bg-[#352a1b] px-3 py-2 text-xs leading-relaxed text-[#f2bc69]">{error}</p>}
      <form onSubmit={event => { event.preventDefault(); void sendMessage(); }} className="shrink-0 border-t border-[#39334b] bg-[#191724] p-3">
        <div className="flex items-end gap-2 rounded-xl border border-[#39334b] bg-[#12111a] p-2 focus-within:border-[#7566ae]">
          <textarea ref={inputRef} rows={1} maxLength={6000} value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder="Ask about a patient or study…" aria-label="Message Interpretation assistant" className="max-h-28 min-h-10 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-sm leading-relaxed text-[#f3efff] outline-none placeholder:text-[#827b99] disabled:opacity-60"/>
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Send message" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#7965df] text-white hover:bg-[#8b78f0] disabled:cursor-not-allowed disabled:opacity-45"><Send className="h-4 w-4"/></button>
        </div>
        <p className="mt-2 px-1 text-[11px] leading-relaxed text-[#938ca8]">Relevant patient and study details are sent to Groq. Review your organization’s data policy.</p>
      </form>
    </section>}
  </>;
}
