import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { User, TempLead, WaTemplate } from '../types';
import { apiService } from '../services/api';
import { Icons } from './Icons';

interface Props {
  currentUser: User | null;
  embedded?: boolean;
}

interface ParsedContact {
  userName?: string;
  userNumber: string;
}

// ── Approved-template support ────────────────────────────────────────────
// A template can be used for bulk send when it only needs plain-text {{1}}, {{2}}… body variables.
const bodyOf = (t: WaTemplate) => t.components?.find(c => c.type === 'BODY');

function templateVarCount(t: WaTemplate): number {
  const matches = [...(bodyOf(t)?.text || '').matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map(m => Number(m[1]));
  return matches.length ? Math.max(...matches) : 0;
}

/** Returns why a template can't be used for bulk send, or null when it can. */
function templateUnsupportedReason(t: WaTemplate): string | null {
  if (t.parameterFormat === 'NAMED') return 'uses named variables';
  const header = t.components?.find(c => c.type === 'HEADER');
  if (header && (header.format !== 'TEXT' || /\{\{/.test(header.text || ''))) return 'has a media / variable header';
  const buttons = t.components?.find(c => c.type === 'BUTTONS')?.buttons || [];
  if (buttons.some(b => b.type === 'COPY_CODE' || b.type === 'FLOW' || (b.type === 'URL' && /\{\{/.test(b.url || '')))) return 'has dynamic buttons';
  if (!bodyOf(t)?.text) return 'has no body text';
  return null;
}

function renderTemplateBody(t: WaTemplate, values: string[]): string {
  return (bodyOf(t)?.text || '').replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => {
    const v = (values[Number(n) - 1] || '').trim();
    return v || `{{${n}}}`;
  });
}

function parseContactsFromWorkbook(buf: ArrayBuffer): ParsedContact[] {
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa: string[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as string[][];
  if (!aoa.length) return [];

  const headerRow = aoa[0].map(h => String(h).trim().toLowerCase());
  const phoneColIdx = headerRow.findIndex(h => /phone|number|mobile/.test(h));
  const nameColIdx = headerRow.findIndex(h => /name/.test(h));
  const hasHeader = phoneColIdx !== -1;

  const dataRows = hasHeader ? aoa.slice(1) : aoa;
  const effectivePhoneCol = hasHeader ? phoneColIdx : 0;
  const effectiveNameCol = hasHeader ? nameColIdx : (dataRows[0]?.length > 1 ? 1 : -1);

  const contacts: ParsedContact[] = [];
  for (const row of dataRows) {
    const rawNumber = String(row[effectivePhoneCol] ?? '').trim();
    const digits = rawNumber.replace(/\D/g, '');
    if (!digits) continue;
    const userName = effectiveNameCol !== -1 ? String(row[effectiveNameCol] ?? '').trim() : '';
    contacts.push({ userNumber: digits, userName: userName || undefined });
  }
  return contacts;
}

// Matches the backend's cleanIndianMobileNumber so duplicates are dropped before chunking.
function normalizeNumber(digits: string): string {
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  return digits;
}

function dedupeContacts(list: ParsedContact[]): ParsedContact[] {
  const seen = new Set<string>();
  const out: ParsedContact[] = [];
  for (const c of list) {
    const key = normalizeNumber(c.userNumber);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

// Contacts per request: keeps each request short so large uploads don't hit
// gateway/proxy timeouts, and lets the UI show real progress.
const SEND_CHUNK_SIZE = 25;

interface SendProgress {
  processed: number;
  total: number;
}

interface SentMessage {
  userNumber: string;
  userName: string;
  message: string;
  existingLead: boolean;
  sentAt: string;
}

interface SendResult {
  campaignName: string;
  total: number;
  sent: number;
  failed: number;
  failures: { userNumber: string; error: string }[];
  sentMessages: SentMessage[];
  aborted?: string;
}

function formatDate(v: string | { $date: string } | undefined | null) {
  if (!v) return '-';
  const raw = typeof v === 'string' ? v : v.$date;
  return new Date(raw).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const BulkMsgView: React.FC<Props> = ({ currentUser, embedded = false }) => {
  const [contacts, setContacts] = useState<ParsedContact[]>([]);
  const [fileName, setFileName] = useState('');
  const [campaignName, setCampaignName] = useState('');
  const [message, setMessage] = useState('');
  const [campaignNames, setCampaignNames] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [progress, setProgress] = useState<SendProgress | null>(null);
  const [sendResult, setSendResult] = useState<SendResult | null>(null);
  const [tempLeads, setTempLeads] = useState<TempLead[]>([]);
  const [isLoadingProspects, setIsLoadingProspects] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Approved Meta templates (optional alternative to the default message)
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateValues, setTemplateValues] = useState<string[]>([]);
  const selectedTemplate = templates.find(t => t._id === selectedTemplateId) || null;
  const templateVars = selectedTemplate ? templateVarCount(selectedTemplate) : 0;

  const handleSelectTemplate = (id: string) => {
    setSelectedTemplateId(id);
    const t = templates.find(x => x._id === id);
    if (!t) {
      setTemplateValues([]);
      setMessage('');
      return;
    }
    const vals = Array(templateVarCount(t)).fill('');
    setTemplateValues(vals);
    setMessage(renderTemplateBody(t, vals));
  };

  const handleTemplateValue = (idx: number, value: string) => {
    if (!selectedTemplate) return;
    const vals = [...templateValues];
    vals[idx] = value;
    setTemplateValues(vals);
    setMessage(renderTemplateBody(selectedTemplate, vals));
  };

  const loadProspects = async () => {
    setIsLoadingProspects(true);
    try {
      setTempLeads(await apiService.getTempCampaignLeads());
    } finally {
      setIsLoadingProspects(false);
    }
  };

  useEffect(() => {
    apiService.getCampaignNames().then(setCampaignNames);
    apiService.fetchApprovedBulkTemplates().then(setTemplates).catch(err => console.warn('Could not load approved templates:', err));
    loadProspects();
  }, []);

  // Warn before closing / reloading the tab while a campaign is still sending.
  useEffect(() => {
    if (!isSending) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isSending]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = dedupeContacts(parseContactsFromWorkbook(buf));
      if (!parsed.length) {
        alert('No phone numbers found in that file. Make sure it has a "Phone" / "Number" column.');
        return;
      }
      setContacts(parsed);
      setFileName(file.name);
      setSendResult(null);
    } catch (err) {
      console.error('Failed to parse Excel file', err);
      alert('Could not read that file. Please upload a valid .xlsx, .xls or .csv file.');
    } finally {
      e.target.value = '';
    }
  };

  const clearUpload = () => {
    setContacts([]);
    setFileName('');
  };

  const handleSend = async () => {
    if (!contacts.length || !message.trim() || !campaignName.trim()) return;
    if (selectedTemplate && templateValues.some(v => !v.trim())) {
      alert('Please fill in every template variable before sending.');
      return;
    }
    const name = campaignName.trim();
    const text = message.trim();
    const template = selectedTemplate
      ? { templateName: selectedTemplate.name, templateLanguage: selectedTemplate.language, bodyParams: templateValues }
      : undefined;

    const totals: SendResult = { campaignName: name, total: contacts.length, sent: 0, failed: 0, failures: [], sentMessages: [] };
    setIsSending(true);
    setSendResult(null);
    setProgress({ processed: 0, total: contacts.length });

    try {
      for (let i = 0; i < contacts.length; i += SEND_CHUNK_SIZE) {
        const chunk = contacts.slice(i, i + SEND_CHUNK_SIZE);
        try {
          const result = await apiService.sendBulkCampaign(chunk, text, name, template);
          totals.sent += result.sent;
          totals.failed += result.failed;
          totals.failures.push(...result.failures);
          totals.sentMessages.push(...result.sentMessages);
        } catch (err) {
          console.error('Bulk campaign chunk failed', err);
          // Stop here: the remaining contacts were never attempted.
          totals.aborted = `${err instanceof Error ? err.message : 'Request failed'} — ${contacts.length - i} contact(s) were not sent.`;
          break;
        }
        setProgress({ processed: Math.min(i + chunk.length, contacts.length), total: contacts.length });
      }

      setSendResult({ ...totals });
      // Keep the form filled when nothing went out, so the user can fix and retry.
      if (totals.sent > 0) {
        clearUpload();
        setMessage('');
        setSelectedTemplateId('');
        setTemplateValues([]);
        setCampaignName('');
      }
      apiService.getCampaignNames().then(setCampaignNames);
      loadProspects();
    } finally {
      setIsSending(false);
      setProgress(null);
    }
  };

  // Unique failure reasons with how many contacts hit each one.
  const failureReasons = sendResult
    ? Object.entries(
        sendResult.failures.reduce<Record<string, number>>((acc, f) => {
          acc[f.error] = (acc[f.error] || 0) + 1;
          return acc;
        }, {})
      )
    : [];
  const progressPct = progress && progress.total ? Math.round((progress.processed / progress.total) * 100) : 0;

  return (
    <div className={embedded ? 'text-slate-700 flex flex-col' : 'flex-1 min-h-0 min-w-0 overflow-y-auto p-3 sm:p-6 text-slate-700 flex flex-col'}>
      <div className="max-w-7xl w-full mx-auto space-y-5">
        {!embedded && (
        <div className="flex items-center gap-3 px-1 py-1">
          <div className="text-[#25D366] shrink-0">
            <Icons.WhatsApp className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Bulk WhatsApp Campaign</h1>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Upload an Excel of contacts and send a WhatsApp campaign to all of them. New contacts automatically become leads once they reply.
            </p>
          </div>
        </div>
        )}

        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-8 space-y-6">
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-slate-800">1. Upload Excel</h3>
            <p className="text-[11px] text-slate-400">
              A "Phone"/"Number" column is required; a "Name" column is optional.
            </p>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFileChange} />
            <div className="pt-2 flex items-center gap-3 flex-wrap">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#f0fdf4] dark:bg-green-950/40 hover:bg-green-100 dark:hover:bg-green-900/60 text-[#15803d] dark:text-green-300 font-bold text-xs rounded-xl border border-green-200/80 dark:border-green-800/80 transition-all shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Icons.Upload className="w-4 h-4 text-[#15803d] dark:text-green-300" />
                <span>Choose File</span>
              </button>
              {fileName && (
                <div className="flex items-center gap-2 text-xs text-[#15803d] dark:text-green-300 bg-[#f0fdf4] dark:bg-green-950/40 px-3 py-2 rounded-xl border border-green-200/80 dark:border-green-800/80">
                  <Icons.FileText className="w-4 h-4 text-[#25D366]" />
                  <span className="font-semibold">{fileName}</span>
                  <span className="text-[#15803d]/70 dark:text-green-400/70">({contacts.length} contact{contacts.length === 1 ? '' : 's'})</span>
                  <button onClick={clearUpload} disabled={isSending} className="text-slate-400 hover:text-red-500 ml-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"><Icons.X className="w-4 h-4" /></button>
                </div>
              )}
            </div>
          </div>

          {contacts.length > 0 && (
            <div className="border border-slate-200 rounded-2xl overflow-hidden max-w-xl">
              <div className="max-h-48 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Name</th>
                      <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Number</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contacts.slice(0, 50).map((c, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="px-3 py-1.5 text-slate-600">{c.userName || <span className="text-slate-300">-</span>}</td>
                        <td className="px-3 py-1.5 text-slate-800 font-semibold">{c.userNumber}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {contacts.length > 50 && (
                <div className="px-3 py-1.5 bg-slate-50 text-[11px] text-slate-400 border-t border-slate-100">…and {contacts.length - 50} more</div>
              )}
            </div>
          )}

          <div className="space-y-2 pt-2">
            <h3 className="text-sm font-bold text-slate-800">2. Campaign Name</h3>
            <input
              list="bulk-campaign-name-options"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="e.g. August Cold Outreach"
              disabled={isSending}
              className="w-full max-w-xl p-3 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-all"
            />
            <datalist id="bulk-campaign-name-options">
              {campaignNames.map(name => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-xl">
              <h3 className="text-sm font-bold text-slate-800">3. Message</h3>
              {templates.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">Template:</span>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => handleSelectTemplate(e.target.value)}
                    disabled={isSending}
                    className="px-2.5 py-1 text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-[#25D366]/30"
                  >
                    <option value="">Default message</option>
                    {templates.map(t => {
                      const reason = templateUnsupportedReason(t);
                      return (
                        <option key={t._id} value={t._id} disabled={!!reason}>
                          {t.name} ({t.language}){reason ? ` — ${reason}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            {selectedTemplate && templateVars > 0 && (
              <div className="max-w-xl space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-semibold text-slate-600">
                  Fill the template variables (same value goes to every contact; type <code className="font-mono bg-white px-1 rounded">{'{{name}}'}</code> to insert each contact's name)
                </p>
                {templateValues.map((v, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-1 rounded shrink-0">{`{{${i + 1}}}`}</span>
                    <input
                      value={v}
                      onChange={(e) => handleTemplateValue(i, e.target.value)}
                      disabled={isSending}
                      placeholder={`Value for variable ${i + 1}`}
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#25D366]/30"
                    />
                  </div>
                ))}
              </div>
            )}

            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter your campaign message here... (type {{name}} to insert each contact's name)"
              disabled={isSending || !!selectedTemplate}
              readOnly={!!selectedTemplate}
              className="w-full max-w-xl h-32 p-3 sm:p-4 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-700 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-all resize-none disabled:bg-slate-50"
            />
            {selectedTemplate && (
              <p className="text-[11px] text-slate-400 max-w-xl">Preview of the approved template “{selectedTemplate.name}” as it will be sent.</p>
            )}
          </div>

          <div className="pt-2">
            <button
              onClick={handleSend}
              disabled={!contacts.length || !message.trim() || !campaignName.trim() || isSending}
              className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all disabled:bg-slate-100 dark:disabled:bg-slate-800/80 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:border disabled:border-slate-200 dark:disabled:border-slate-700 disabled:shadow-none disabled:cursor-not-allowed bg-[#16a34a] hover:bg-[#15803d] active:bg-[#166534] text-white shadow-xs hover:shadow-md cursor-pointer"
            >
              {isSending ? (
                <Icons.RefreshCcw className="w-4 h-4 animate-spin text-current" />
              ) : (
                <Icons.Send className="w-4 h-4 text-current" />
              )}
              <span>
                {isSending
                  ? `Sending... ${progress ? `${progress.processed}/${progress.total}` : ''}`
                  : `Send to ${contacts.length} Contact${contacts.length === 1 ? '' : 's'}`}
              </span>
            </button>

            {isSending && progress && (
              <div className="mt-4 max-w-xl space-y-1.5" role="status" aria-live="polite">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Sending campaign — please keep this page open</span>
                  <span className="text-[#15803d]">{progressPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#16a34a] transition-all duration-500"
                    style={{ width: `${Math.max(progressPct, 3)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  {progress.processed} of {progress.total} contacts processed
                </p>
              </div>
            )}

            {sendResult && !isSending && (
              <div
                className={`mt-4 max-w-xl rounded-2xl border p-4 space-y-3 ${
                  sendResult.sent > 0 && !sendResult.failed && !sendResult.aborted
                    ? 'border-green-200 bg-[#f0fdf4] dark:bg-green-950/30 dark:border-green-800'
                    : sendResult.sent > 0
                      ? 'border-amber-200 bg-amber-50'
                      : 'border-red-200 bg-red-50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {sendResult.sent > 0 && !sendResult.failed && !sendResult.aborted ? (
                      <Icons.CheckCircle className="w-5 h-5 text-[#16a34a] shrink-0" />
                    ) : (
                      <Icons.AlertCircle className={`w-5 h-5 shrink-0 ${sendResult.sent > 0 ? 'text-amber-500' : 'text-red-500'}`} />
                    )}
                    <h4 className="text-sm font-bold text-slate-800">Campaign "{sendResult.campaignName}"</h4>
                  </div>
                  <button onClick={() => setSendResult(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer" title="Dismiss">
                    <Icons.X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  {[
                    { label: 'Sent', value: sendResult.sent, cls: 'text-[#15803d]' },
                    { label: 'Failed', value: sendResult.failed, cls: 'text-red-600' },
                    { label: 'To existing leads', value: sendResult.sentMessages.filter(m => m.existingLead).length, cls: 'text-slate-600' },
                    { label: 'Uploaded', value: sendResult.total, cls: 'text-slate-800' },
                  ].map(s => (
                    <div key={s.label} className="rounded-xl bg-white/80 border border-slate-200/70 py-2">
                      <div className={`text-base font-bold ${s.cls}`}>{s.value}</div>
                      <div className="text-[10px] font-semibold uppercase text-slate-400">{s.label}</div>
                    </div>
                  ))}
                </div>
                {sendResult.aborted && (
                  <p className="text-[11px] font-semibold text-red-600">Stopped: {sendResult.aborted}</p>
                )}
                {failureReasons.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-slate-600">Why messages failed (from WhatsApp):</p>
                    <ul className="space-y-1">
                      {failureReasons.map(([reason, count]) => (
                        <li key={reason} className="text-[11px] text-slate-600 bg-white/80 border border-slate-200/70 rounded-lg px-2.5 py-1.5">
                          <span className="font-bold text-red-600">{count}×</span> {reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {sendResult.sentMessages.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-slate-600">Messages sent ({sendResult.sentMessages.length}):</p>
                    <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200/70 bg-white/80 divide-y divide-slate-100">
                      {sendResult.sentMessages.map(m => (
                        <div key={m.userNumber} className="px-3 py-2 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[11px] text-slate-700 min-w-0 truncate">
                              <span className="font-semibold">{m.userName && m.userName !== 'Unknown' ? m.userName : '-'}</span>
                              <span className="text-slate-400"> · {m.userNumber}</span>
                            </div>
                            <span className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${m.existingLead ? 'bg-blue-50 text-blue-600 border border-blue-100' : 'bg-[#f0fdf4] text-[#15803d] border border-green-200/80'}`}>
                              {m.existingLead ? 'Existing lead' : 'New contact'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 whitespace-pre-wrap break-words">{m.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {sendResult.sent > 0 && (
                  <p className="text-[11px] text-slate-500">
                    "Sent" means WhatsApp accepted the message. A number that isn't on WhatsApp can still fail to deliver after this.
                    Messages to existing leads are also saved in that lead's chat history.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="pt-4">
            <div className="border border-slate-200 rounded-2xl p-5 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Prospects Awaiting Reply</h4>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    Contacts sent a campaign message but not yet replied. Once they reply, they become a lead and drop off this list.
                  </p>
                </div>
                <button
                  onClick={loadProspects}
                  className="p-2 hover:bg-green-50 dark:hover:bg-green-950/40 rounded-xl text-slate-400 hover:text-[#15803d] dark:hover:text-green-400 transition-colors cursor-pointer"
                  title="Refresh"
                >
                  <Icons.RefreshCcw className={`w-4 h-4 ${isLoadingProspects ? 'animate-spin text-[#25D366]' : ''}`} />
                </button>
              </div>

              {tempLeads.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-slate-400">
                  <Icons.Chat className="w-10 h-10 opacity-15 mb-2" />
                  <p className="text-xs font-bold">No prospects waiting</p>
                </div>
              ) : (
                <div className="overflow-x-auto pt-2">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-100">
                      <tr>
                        <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Name</th>
                        <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Number</th>
                        <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Campaign</th>
                        <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Message</th>
                        <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Sent</th>
                        <th className="text-left px-3 py-2 text-[10px] font-bold text-slate-400 uppercase">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tempLeads.map(t => (
                        <tr key={t._id} className="border-t border-slate-100">
                          <td className="px-3 py-2 text-slate-700 text-[14px] font-semibold">{t.userName}</td>
                          <td className="px-3 py-2 text-slate-600">{t.userNumber}</td>
                          <td className="px-3 py-2 text-slate-600">{t.campaignName}</td>
                          <td className="px-3 py-2 text-slate-600 text-[11px] max-w-xs">
                            <p className="line-clamp-2 whitespace-pre-wrap break-words" title={t.message || ''}>{t.message || <span className="text-slate-300">-</span>}</p>
                          </td>
                          <td className="px-3 py-2 text-slate-500 text-[11px]">{formatDate(t.sentAt)}</td>
                          <td className="px-3 py-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${t.status === 'sent' ? 'bg-[#f0fdf4] dark:bg-green-950/50 text-[#15803d] dark:text-green-300 border border-green-200/80 dark:border-green-800' : 'bg-red-50 text-red-600'}`}>
                              {t.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BulkMsgView;
