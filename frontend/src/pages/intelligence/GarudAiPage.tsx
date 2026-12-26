import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, FileText, Send, ShieldCheck, Trash2, X } from 'lucide-react';
import { api } from '../../services/api';
import {
  answerClientOperationalQuery,
  clearUserAiChatHistory,
  deleteAiChatMessage,
  deleteClientAiReport,
  getLocalUserAiReports,
  listClientAiReports,
  saveAiChatMessage,
  saveClientAiReport,
  subscribeToUserAiChats,
  type AiChatMessage,
} from '../../services/clientIntelligence';
import { useAuth } from '../../context/AuthContext';

interface BriefingReport {
  id: string;
  reportType: string;
  content: string;
  modelUsed?: string;
  createdAt?: any;
}

const SUGGESTED_QUESTIONS = [
  'Which department may experience the highest bed occupancy tomorrow?',
  'Which inventory items require immediate replenishment?',
  'Summarize the expected admissions for the next three days.',
  'Explain why the ICU resource shortage alerts were generated.',
  'Generate a concise weekly resource utilization summary.',
];

const REPORT_TYPES = [
  {
    id: 'executive_summary',
    label: 'Executive Operations Summary',
    prompt:
      'Generate a structured Executive Hospital Operations Summary using ONLY the authorized snapshot. Cover: (1) Overall Bed Capacity & Occupancy, (2) Department Highlights, (3) Staffing & Equipment Status, (4) Inventory Risks, and (5) Priority Actions requiring human approval.',
  },
  {
    id: 'department_performance',
    label: 'Department Performance Brief',
    prompt:
      'Generate a department-by-department performance brief from the authorized snapshot. For each department report total beds, occupied/available beds, occupancy percentage, active admissions, and staffing readiness. Highlight units needing attention.',
  },
  {
    id: 'resource_risk',
    label: 'Resource Shortage Risk Report',
    prompt:
      'Generate a prioritized Resource Shortage Risk Report from the authorized snapshot. Separate findings into Critical Risks, Warning Risks, and Equipment/Inventory Watch. State exact quantities, thresholds, and suggested operational follow-ups.',
  },
  {
    id: 'weekly_utilization',
    label: 'Weekly Utilization Outlook',
    prompt:
      'Generate a concise Weekly Resource Utilization Summary based strictly on the authorized snapshot. Include current utilization, key bottlenecks, open operational alerts, inventory watch items, and staffing readiness.',
  },
];

function cleanAiText(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/\*/g, '')
    .replace(/`/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^-{3,}\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatReportDate(val: any): string {
  if (!val) return '';
  const dt = typeof val === 'string' ? new Date(val) : val?.toDate?.();
  if (!dt || isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const GarudAiPage: React.FC = () => {
  const { user, health } = useAuth();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [reports, setReports] = useState<BriefingReport[]>([]);
  const [generatingType, setGeneratingType] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<BriefingReport | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [deletingReportId, setDeletingReportId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load ONLY the signed-in user's own briefings (immediately hydrated from user-scoped store + cloud sync)
  const loadReports = async () => {
    if (!user) return;
    setReports(getLocalUserAiReports(user.uid));
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.get<{ items: any[] }>('/ai/reports');
        setReports(res.items.filter((r) => !r.createdByUid || r.createdByUid === user.uid));
      } else {
        setReports(await listClientAiReports(user));
      }
    } catch {
      // keep user-scoped local briefings
    }
  };

  useEffect(() => {
    if (!user) return;
    setReports([]);
    setSelectedReport(null);
    loadReports();
  }, [user?.uid, health?.firebaseAdminConfigured]);

  // Load & sync ONLY the signed-in user's own GARUD AI chat history (never shows another user's chats)
  useEffect(() => {
    if (!user) return;
    setLoadingHistory(true);
    setMessages([]);
    const unsub = subscribeToUserAiChats(user.uid, (docs) => {
      setMessages(docs);
      setLoadingHistory(false);
    });
    return () => unsub();
  }, [user?.uid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  useEffect(() => {
    if (!selectedReport) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedReport(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedReport]);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || sending || !user) return;
    const priorHistory = messages
      .filter((m) => m.meta !== 'Error' && m.text.trim())
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 1400) }));
    setQuestion('');
    setConfirmClear(false);
    setActionError(null);
    setSending(true);

    const savedUserMsg = await saveAiChatMessage(user, { role: 'user', text: trimmed });
    setMessages((prev) => (prev.some((m) => m.id === savedUserMsg.id) ? prev : [...prev, savedUserMsg]));

    try {
      const res = health?.firebaseAdminConfigured
        ? await api.post<{ answer: string; modelUsed: string; liveGemini: boolean }>('/ai/assistant', {
            question: trimmed,
            history: priorHistory,
          })
        : await answerClientOperationalQuery(user, trimmed, priorHistory);

      const cleanedAnswer = cleanAiText(res.answer);
      const metaLabel = res.liveGemini ? `GARUD AI · ${res.modelUsed}` : res.modelUsed;
      const savedBotMsg = await saveAiChatMessage(user, {
        role: 'assistant',
        text: cleanedAnswer,
        meta: metaLabel,
      });
      setMessages((prev) => (prev.some((m) => m.id === savedBotMsg.id) ? prev : [...prev, savedBotMsg]));
    } catch (err: any) {
      const errText = err?.message || 'Unable to reach GARUD AI service.';
      const savedErrMsg = await saveAiChatMessage(user, {
        role: 'assistant',
        text: errText,
        meta: 'Error',
      });
      setMessages((prev) => (prev.some((m) => m.id === savedErrMsg.id) ? prev : [...prev, savedErrMsg]));
    } finally {
      setSending(false);
    }
  };

  const handleDeleteOne = async (msg: AiChatMessage) => {
    if (!user) return;
    setDeletingId(msg.id);
    setActionError(null);
    try {
      await deleteAiChatMessage(user.uid, msg.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err: any) {
      setActionError(err?.message || 'Could not delete message.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearHistory = async () => {
    if (!user) return;
    setClearing(true);
    setActionError(null);
    try {
      await clearUserAiChatHistory(user.uid);
      setMessages([]);
      setConfirmClear(false);
    } catch (err: any) {
      setActionError(err?.message || 'Could not clear chat history.');
    } finally {
      setClearing(false);
    }
  };

  const generateReport = async (reportConfig: (typeof REPORT_TYPES)[number]) => {
    if (!user || generatingType) return;
    setGeneratingType(reportConfig.id);
    setActionError(null);
    try {
      if (health?.firebaseAdminConfigured) {
        const res = await api.post<{ report: any }>('/ai/reports', { reportType: reportConfig.id });
        const created: BriefingReport = {
          ...res.report,
          content: cleanAiText(String(res.report?.content || '')),
        };
        setReports((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
        setSelectedReport(created);
      } else {
        const res = await answerClientOperationalQuery(user, reportConfig.prompt);
        const cleaned = cleanAiText(res.answer);
        const modelLabel = res.liveGemini ? `GARUD AI · ${res.modelUsed}` : res.modelUsed;
        const saved = await saveClientAiReport(user, reportConfig.id, cleaned, modelLabel);
        setReports((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
        setSelectedReport(saved);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to generate briefing.');
    } finally {
      setGeneratingType(null);
    }
  };

  const handleDeleteReport = async (rep: BriefingReport) => {
    if (!user) return;
    setDeletingReportId(rep.id);
    setActionError(null);
    try {
      await deleteClientAiReport(user.uid, rep.id);
      setReports((prev) => prev.filter((r) => r.id !== rep.id));
      if (selectedReport?.id === rep.id) setSelectedReport(null);
    } catch (err: any) {
      setActionError(err?.message || 'Could not delete briefing.');
    } finally {
      setDeletingReportId(null);
    }
  };

  const handleCopyReport = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="space-y-6">
      {/* Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#10243A] pb-4">
        <div className="flex items-center gap-3.5">
          <img src="/assets/garud-logo.png" alt="GARUD AI" className="h-10 w-10 object-contain shrink-0" />
          <div>
            <p className="text-[11.5px] font-semibold text-[#176B87]">
              Operational Intelligence Desk
            </p>
            <h2 className="text-[26px] font-bold leading-tight text-[#10243A]">
              GARUD AI
            </h2>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 border border-[#D9DDD6] rounded-[6px] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#256B52]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Private to {user?.name || 'Your Account'}</span>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="ms-panel-in border border-[#D9B6B6] border-l-[3px] border-l-[#A93636] rounded-[8px] bg-white px-4 py-3 text-[12.5px] font-medium text-[#8C2B2B]"
        >
          {actionError}
        </div>
      )}

      {/* Asymmetric Split: Dialogue Sheet (8) + Personal Briefings Rail (4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 border border-[#D9DDD6] rounded-[12px] bg-white overflow-hidden">
        {/* Left: Dialogue Sheet */}
        <section className="xl:col-span-8 flex flex-col min-h-[560px]">
          <div className="border-b border-[#E3E6E0] bg-[#FCFCFA] px-5 py-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11.5px] font-semibold text-[#5C6B77]">
                Suggested Inquiries
              </p>

              {messages.length > 0 && (
                <div className="flex items-center gap-2">
                  {!confirmClear ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#D9DDD6] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#5C6B77] hover:border-[#A93636] hover:text-[#A93636]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear Chat History</span>
                    </button>
                  ) : (
                    <div className="ms-panel-in inline-flex items-center gap-1.5">
                      <span className="text-[11.5px] font-semibold text-[#A93636]">
                        Delete all?
                      </span>
                      <button
                        type="button"
                        disabled={clearing}
                        onClick={handleClearHistory}
                        className="rounded-[4px] bg-[#A93636] px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-[#8E2A2A] disabled:opacity-60"
                      >
                        {clearing ? 'Deleting...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        disabled={clearing}
                        onClick={() => setConfirmClear(false)}
                        className="rounded-[4px] border border-[#D9DDD6] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#4A5A67] hover:border-[#10243A]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => ask(sq)}
                  className="inline-flex items-center gap-1 rounded-[5px] border border-[#D9DDD6] bg-white px-2.5 py-1 text-[12px] font-medium text-[#24384C] hover:border-[#10243A] hover:text-[#10243A] text-left"
                >
                  <span>{sq}</span>
                  <ArrowUpRight className="h-3 w-3 shrink-0 text-[#86929C]" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-7 space-y-6 bg-white max-h-[520px]">
            {loadingHistory ? (
              <div className="space-y-3 max-w-md py-4">
                <p className="text-[12.5px] font-semibold text-[#5C6B77]">Loading your chat history...</p>
                <div className="ms-skeleton h-3 w-full" />
                <div className="ms-skeleton h-3 w-4/5" />
                <div className="ms-skeleton h-3 w-3/5" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-start justify-center py-14 max-w-lg">
                <p className="text-[12px] font-semibold text-[#176B87] mb-2">Ready</p>
                <h3 className="text-[22px] font-bold leading-snug text-[#10243A]">
                  Ask about hospital occupancy, admissions forecasts, inventory risks, or readiness.
                </h3>
                <p className="mt-2.5 text-[13.5px] text-[#5C6B77] leading-relaxed">
                  Your conversations and generated briefings are visible only to you and stay saved until you delete them.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`group ms-msg-in flex items-start gap-2 ${
                    m.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {m.role === 'user' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDeleteOne(m)}
                        disabled={deletingId === m.id}
                        aria-label="Delete message"
                        title="Delete message"
                        className="mt-2 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 rounded-[4px] p-1 text-[#788794] hover:bg-[#FDF2F2] hover:text-[#A93636] transition-opacity"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <div className="max-w-[82%] rounded-[10px] rounded-br-[3px] bg-[#10243A] px-4 py-2.5 text-[13.5px] font-medium leading-relaxed text-white">
                        {m.text}
                      </div>
                    </>
                  ) : (
                    <>
                      <article className="max-w-[90%] pl-4 border-l-[2.5px] border-l-[#168C83] py-0.5 text-[13.5px] leading-[1.65] text-[#14222F] whitespace-pre-wrap">
                        <p className="text-[11px] font-bold text-[#168C83] mb-1.5">
                          GARUD Briefing
                        </p>
                        <div>{cleanAiText(m.text)}</div>
                        {m.meta && (
                          <p className="mt-2.5 pt-2 border-t border-[#ECEDE8] text-[11px] font-medium text-[#707F8C]">
                            {m.meta}
                          </p>
                        )}
                      </article>
                      <button
                        type="button"
                        onClick={() => handleDeleteOne(m)}
                        disabled={deletingId === m.id}
                        aria-label="Delete message"
                        title="Delete message"
                        className="mt-1 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 rounded-[4px] p-1 text-[#788794] hover:bg-[#FDF2F2] hover:text-[#A93636] transition-opacity"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="ms-msg-in pl-4 border-l-[2.5px] border-l-[#C5CCC6] space-y-2 max-w-sm">
                <p className="text-[12px] font-semibold text-[#5C6B77]">
                  Preparing briefing...
                </p>
                <div className="ms-skeleton h-2.5 w-full" />
                <div className="ms-skeleton h-2.5 w-4/5" />
                <div className="ms-skeleton h-2.5 w-3/5" />
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(question);
            }}
            className="border-t border-[#D9DDD6] bg-[#FAFAF7] p-4 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Write an operational question..."
              className="flex-1 h-11 px-4 text-[13.5px]"
            />
            <button
              type="submit"
              disabled={sending || !question.trim()}
              className="inline-flex h-11 items-center gap-2 rounded-[5px] bg-[#10243A] px-5 text-[13px] font-semibold text-white hover:bg-[#176B87] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>

        {/* Right: Personal Briefings Archive Rail */}
        <aside className="xl:col-span-4 border-t xl:border-t-0 xl:border-l border-[#D9DDD6] bg-[#FCFCFA] flex flex-col">
          <div className="px-5 py-4 border-b border-[#E3E6E0]">
            <p className="text-[11.5px] font-semibold text-[#5C6B77]">
              My Report Archive
            </p>
            <h3 className="text-[17px] font-bold text-[#10243A] mt-0.5">
              Generated Briefings
            </h3>
            <p className="text-[12.5px] text-[#63727E] mt-0.5">
              Visible only to you. Click to generate and read the full report.
            </p>
          </div>

          <div className="p-4 border-b border-[#E3E6E0] divide-y divide-[#ECEEE9]">
            {REPORT_TYPES.map((r) => {
              const isBusy = generatingType === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={Boolean(generatingType)}
                  onClick={() => generateReport(r)}
                  className="group flex w-full items-center justify-between py-2.5 px-1 text-left text-[13px] font-semibold text-[#14222F] hover:text-[#176B87] disabled:opacity-55"
                >
                  <span>{isBusy ? `Generating ${r.label}...` : r.label}</span>
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[#707F8C] group-hover:text-[#176B87] transition-transform group-hover:translate-x-[1px]" />
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[420px]">
            {generatingType && (
              <div className="ms-panel-in border border-[#D9DDD6] rounded-[8px] bg-white p-3.5 space-y-2">
                <p className="text-[12px] font-semibold text-[#176B87]">
                  Compiling full operational briefing...
                </p>
                <div className="ms-skeleton h-2.5 w-full" />
                <div className="ms-skeleton h-2.5 w-4/5" />
                <div className="ms-skeleton h-2.5 w-3/5" />
              </div>
            )}

            {reports.length === 0 && !generatingType ? (
              <p className="py-6 text-center text-[12px] font-medium text-[#788794]">
                No saved briefings yet
              </p>
            ) : (
              reports.map((rep) => (
                <article
                  key={rep.id}
                  className="ms-panel-in border border-[#D9DDD6] rounded-[8px] bg-white p-3.5 space-y-2 hover:border-[#9DA9B2] transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedReport(rep)}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="text-[12px] font-bold text-[#176B87] capitalize hover:underline">
                        {String(rep.reportType).replace(/_/g, ' ')}
                      </p>
                      {formatReportDate(rep.createdAt) && (
                        <p className="text-[10.5px] font-medium text-[#788794]">
                          {formatReportDate(rep.createdAt)}
                        </p>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteReport(rep)}
                      disabled={deletingReportId === rep.id}
                      aria-label="Delete briefing"
                      title="Delete briefing"
                      className="rounded-[4px] p-1 text-[#788794] hover:bg-[#FDF2F2] hover:text-[#A93636]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-[12.5px] text-[#4A5A67] line-clamp-3 leading-relaxed whitespace-pre-wrap">
                    {cleanAiText(String(rep.content || ''))}
                  </p>
                  <div className="flex items-center justify-between pt-2 border-t border-[#F0F1EC]">
                    <span className="text-[10.5px] font-medium text-[#788794] truncate pr-2">
                      {rep.modelUsed}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedReport(rep)}
                      className="shrink-0 text-[11.5px] font-semibold text-[#10243A] hover:text-[#176B87] hover:underline"
                    >
                      Read Full
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </aside>
      </div>

      {/* Full Briefing Reader Modal */}
      {selectedReport && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Full GARUD AI Briefing"
        >
          <div
            className="ms-backdrop-in fixed inset-0 bg-[#0B1928]/60"
            onClick={() => setSelectedReport(null)}
          />
          <div className="ms-panel-in relative z-10 w-full max-w-2xl max-h-[85vh] flex flex-col rounded-[12px] border border-[#C5CCC6] bg-white shadow-[0_24px_56px_rgba(16,36,58,0.24)] overflow-hidden">
            <div className="flex items-start justify-between gap-4 border-b border-[#E3E6E0] bg-[#FCFCFA] px-6 py-4">
              <div>
                <p className="text-[11px] font-semibold text-[#176B87] uppercase tracking-wide">
                  GARUD AI Briefing
                </p>
                <h3 className="text-[19px] font-bold text-[#10243A] capitalize mt-0.5">
                  {String(selectedReport.reportType).replace(/_/g, ' ')}
                </h3>
                <p className="text-[11.5px] font-medium text-[#63727E] mt-0.5">
                  {formatReportDate(selectedReport.createdAt)
                    ? `${formatReportDate(selectedReport.createdAt)} · `
                    : ''}
                  {selectedReport.modelUsed}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close briefing"
                onClick={() => setSelectedReport(null)}
                className="rounded-[4px] p-1.5 text-[#5C6B77] hover:bg-[#EFEFE9] hover:text-[#10243A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 text-[14px] leading-[1.7] text-[#14222F] whitespace-pre-wrap">
              {cleanAiText(String(selectedReport.content || ''))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E6E0] bg-[#FAFAF7] px-6 py-3.5">
              <button
                type="button"
                disabled={deletingReportId === selectedReport.id}
                onClick={() => handleDeleteReport(selectedReport)}
                className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#D9DDD6] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#A93636] hover:border-[#A93636] hover:bg-[#FDF2F2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyReport(cleanAiText(String(selectedReport.content || '')))}
                  className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#C5CCC6] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#10243A] hover:border-[#10243A]"
                >
                  {copiedReport ? <Check className="h-3.5 w-3.5 text-[#256B52]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedReport ? 'Copied' : 'Copy Text'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReport(null)}
                  className="rounded-[5px] bg-[#10243A] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#176B87]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
