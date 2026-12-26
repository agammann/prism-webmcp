'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ArrowRight from 'lucide-react/icons/arrow-right';
import Braces from 'lucide-react/icons/braces';
import Check from 'lucide-react/icons/check';
import ChevronRight from 'lucide-react/icons/chevron-right';
import CircleAlert from 'lucide-react/icons/circle-exclamation-point';
import Clock3 from 'lucide-react/icons/clock-3';
import CircleDot from 'lucide-react/icons/circle-dot';
import ClipboardPaste from 'lucide-react/icons/clipboard-paste';
import Code2 from 'lucide-react/icons/code-xml';
import FlaskConical from 'lucide-react/icons/flask-conical';
import Gauge from 'lucide-react/icons/gauge';
import Layers3 from 'lucide-react/icons/layers';
import MonitorDot from 'lucide-react/icons/monitor-dot';
import Play from 'lucide-react/icons/play';
import RotateCcw from 'lucide-react/icons/rotate-ccw';
import ScanSearch from 'lucide-react/icons/scan-search';
import ShieldCheck from 'lucide-react/icons/shield-check';
import Sparkles from 'lucide-react/icons/sparkles';
import TerminalSquare from 'lucide-react/icons/square-terminal';

import { WebMCPProvider, type WebMCPActivity } from '@/components/webmcp-provider';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import {
  evaluateSnapshot,
  formatToolNames,
  getSampleSnapshot,
  makeCustomProfile,
  parseSnapshot,
  profiles,
  type EvaluationProfile,
  type EvaluationReport,
  type ProfileKey,
} from '@/lib/evaluator';

type SourceMode = 'sample' | 'snapshot';
type Replacement = 'full' | 'tiny';

const sampleTargets: Record<ProfileKey, string> = {
  commerce: 'https://shop.example',
  operations: 'https://workspace.example',
  editor: 'https://editor.example',
  custom: 'https://your-site.example',
};

function findingIcon(state: 'pass' | 'warn' | 'fail') {
  return state === 'pass' ? <Check className="size-3.5" /> : <CircleAlert className="size-3.5" />;
}

function findingTone(state: 'pass' | 'warn' | 'fail') {
  if (state === 'pass') return 'bg-emerald-100 text-emerald-700';
  if (state === 'warn') return 'bg-amber-100 text-amber-700';
  return 'bg-rose-100 text-rose-700';
}

const syntheticSample = getSampleSnapshot('commerce');
const initialReportMeta = {
  source: 'sample' as SourceMode, synthetic: true, profile: 'commerce' as ProfileKey,
  target: sampleTargets.commerce, contract: profiles.commerce, capturedAt: syntheticSample.capturedAt || '',
  signature: JSON.stringify(['commerce', 'sample', sampleTargets.commerce, '', profiles.commerce]),
};
const syntheticJSON = JSON.stringify({
  ...syntheticSample,
  profile: 'commerce',
  target: 'https://synthetic.example',
  tools: syntheticSample.tools.slice(0, 1),
}, null, 2);

function decodeSnapshotFragment(value: string) {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export default function Home() {
  const [profile, setProfile] = useState<ProfileKey>('commerce');
  const [targetUrl, setTargetUrl] = useState(sampleTargets.commerce);
  const [sourceMode, setSourceMode] = useState<SourceMode>('sample');
  const [snapshotText, setSnapshotText] = useState('');
  const [customIntent, setCustomIntent] = useState(profiles.custom.intent);
  const [customTools, setCustomTools] = useState('your_read_tool, your_write_tool');
  const [customApproval, setCustomApproval] = useState(profiles.custom.approvalRule);
  const [error, setError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [webmcpStatus, setWebmcpStatus] = useState('Checking browser support…');
  const [reportMeta, setReportMeta] = useState(initialReportMeta);
  const [report, setReport] = useState<EvaluationReport>(() => evaluateSnapshot(profiles.commerce, getSampleSnapshot('commerce')));
  const [agentActivity, setAgentActivity] = useState<WebMCPActivity[]>([]);
  const [pendingReplacement, setPendingReplacement] = useState<Replacement | null>(null);
  const replacementDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!pendingReplacement || !replacementDialog.current || replacementDialog.current.open) return;
    replacementDialog.current.showModal();
    replacementDialog.current.querySelector('button')?.focus();
  }, [pendingReplacement]);

  const evaluationProfile: EvaluationProfile = useMemo(
    () => profile === 'custom' ? makeCustomProfile(customIntent, customTools, customApproval) : profiles[profile],
    [customApproval, customIntent, customTools, profile],
  );

  const signature = JSON.stringify([profile, sourceMode, targetUrl, snapshotText, evaluationProfile]);
  const stale = signature !== reportMeta.signature;

  const importSnapshot = useCallback((raw: string) => {
    const imported = parseSnapshot(raw);
    const nextProfile = imported.contract || !imported.profile ? 'custom' : imported.profile;
    const intent = imported.contract?.intent || profiles[nextProfile].intent;
    const names = formatToolNames(imported.contract?.expectedTools ?? imported.tools.map(tool => tool.name));
    const approval = imported.contract?.approvalRule || profiles[nextProfile].approvalRule;
    const contract = nextProfile === 'custom' ? makeCustomProfile(intent, names, approval) : profiles[nextProfile];
    const target = imported.target || 'Unspecified target';
    setProfile(nextProfile); setTargetUrl(target); setSourceMode('snapshot'); setSnapshotText(raw);
    setCustomIntent(intent); setCustomTools(names); setCustomApproval(approval);
    setReport(evaluateSnapshot(contract, imported));
    const synthetic = imported.runtime?.collectionMethod === 'synthetic';
    setReportMeta({ source: 'snapshot', synthetic, profile: nextProfile, target, contract, capturedAt: imported.capturedAt || '', signature: JSON.stringify([nextProfile, 'snapshot', target, raw, contract]) });
    setImportNotice(synthetic ? 'Imported a fictional snapshot with synthetic evidence.' :
      `Imported ${imported.tools.length} ${imported.tools.length === 1 ? 'tool' : 'tools'}. Evidence is supplied by the snapshot and is not independently verified.`);
    setError(null);
  }, []);

  useEffect(() => {
    const prefix = ['#prism-snapshot=', '#lens-snapshot='].find(candidate => window.location.hash.startsWith(candidate));
    if (!prefix) return;
    const fragment = window.location.hash.slice(prefix.length);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#report`);
    queueMicrotask(() => {
      try { importSnapshot(decodeSnapshotFragment(fragment)); }
      catch (reason) { setError(reason instanceof Error ? `Companion import failed: ${reason.message}` : 'Companion import failed.'); }
    });
  }, [importSnapshot]);

  const chooseProfile = useCallback((nextProfile: ProfileKey) => {
    setProfile(nextProfile);
    setError(null);
  }, []);

  const runEvaluation = useCallback((sampleProfile?: ProfileKey) => {
    const nextProfile = sampleProfile ?? profile;
    const source = sampleProfile ? 'sample' : sourceMode;
    const contract = nextProfile === 'custom' ? makeCustomProfile(customIntent, customTools, customApproval) : profiles[nextProfile];
    if (!contract.intent || !contract.approvalRule || !contract.capabilities.length) throw new Error('Complete the custom intent, expected tool names, and approval rule before evaluating.');
    const snapshot = source === 'sample' ? getSampleSnapshot(nextProfile) : parseSnapshot(snapshotText);
    const target = source === 'sample' ? snapshot.target || sampleTargets[nextProfile] : snapshot.target || targetUrl;
    const nextReport = evaluateSnapshot(contract, snapshot);
    const synthetic = snapshot.runtime?.collectionMethod === 'synthetic';
    const meta = { source, synthetic, profile: nextProfile, target, contract, capturedAt: snapshot.capturedAt || '', signature: JSON.stringify([nextProfile, source, target, snapshotText, contract]) };
    setProfile(nextProfile); setSourceMode(source); setTargetUrl(target); setReport(nextReport); setReportMeta(meta); setError(null); setImportNotice(null);
    return { ...nextReport, source, synthetic, profile: nextProfile, target, contract, capturedAt: meta.capturedAt, stale: false };
  }, [profile, sourceMode, customIntent, customTools, customApproval, snapshotText, targetUrl]);

  const applyFullSample = () => {
    setSnapshotText(JSON.stringify({ ...getSampleSnapshot(profile), profile }, null, 2));
    setSourceMode('snapshot');
    setError(null);
    setImportNotice('Fictional sample copied for editing. Change a tool schema or outcome evidence, then evaluate. No site is scanned.');
  };

  const closeReplacement = () => {
    replacementDialog.current?.close();
    setPendingReplacement(null);
  };

  const confirmReplacement = () => {
    const replacement = pendingReplacement;
    closeReplacement();
    if (replacement === 'tiny') importSnapshot(syntheticJSON);
    if (replacement === 'full') {
      applyFullSample();
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Runner snapshot JSON"]')?.focus());
    }
  };

  const resetEvaluation = () => {
    setProfile('commerce'); setTargetUrl(sampleTargets.commerce); setSourceMode('sample'); setSnapshotText('');
    setCustomIntent(profiles.custom.intent); setCustomTools('your_read_tool, your_write_tool'); setCustomApproval(profiles.custom.approvalRule);
    setReport(evaluateSnapshot(profiles.commerce, getSampleSnapshot('commerce')));
    setReportMeta(initialReportMeta);
    setError(null); setImportNotice(null);
  };
  const blocked = report.label === 'Blocked';
  const gaps = report.findings.filter(finding => finding.state !== 'pass');
  const weakTools = report.journey.filter(row => row.state === 'warn').map(row => row.tool);
  const latestReport = { ...report, source: reportMeta.source, synthetic: reportMeta.synthetic, profile: reportMeta.profile, target: reportMeta.target, contract: reportMeta.contract, capturedAt: reportMeta.capturedAt, stale };
  const downloadReport = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ reportVersion: 1, ...latestReport, limitation: 'Rubric over supplied evidence; no independent task or approval verification.' }, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'prism-report.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleWebMCPActivity = useCallback((activity: WebMCPActivity) => {
    setAgentActivity((current) => [activity, ...current].slice(0, 5));
  }, []);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <WebMCPProvider
        context={{ profile, targetUrl, source: sourceMode, intent: evaluationProfile.intent, expectedCapabilities: evaluationProfile.capabilities.map(capability => capability.candidates[0]), approvalRule: evaluationProfile.approvalRule }}
        report={latestReport}
        onChooseProfile={chooseProfile}
        onRunSample={(nextProfile) => runEvaluation(nextProfile)}
        onRunCurrent={() => runEvaluation()}
        onActivity={handleWebMCPActivity}
        onStatus={setWebmcpStatus}
      />

      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#09110f]/92 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center justify-between px-5 lg:px-8">
          <a href="#top" className="flex items-center gap-3">
            <span className="grid size-8 place-items-center rounded-md border border-emerald-300/30 bg-emerald-300/10 text-emerald-200">
              <ScanSearch className="size-4" />
            </span>
            <span className="flex items-baseline gap-2">
              <span className="font-semibold tracking-[-0.03em] text-white">Prism</span>
              <span className="hidden font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-200/55 sm:inline">purpose-aware evals</span>
            </span>
          </a>
          <nav className="flex items-center gap-1" aria-label="Primary navigation">
            <a href="#profiles" className="hidden rounded-md px-3 py-2 text-sm font-medium text-white/60 hover:bg-white/5 hover:text-white sm:inline-flex">Profiles</a>
            <a href="#method" className="hidden rounded-md px-3 py-2 text-sm font-medium text-white/60 hover:bg-white/5 hover:text-white sm:inline-flex">Method</a>
            <Button className="ml-2 bg-emerald-300 text-[#07110e] hover:bg-emerald-200" onClick={resetEvaluation}>
              <RotateCcw className="size-3.5" /> New evaluation
            </Button>
          </nav>
        </div>
      </header>

      <section id="top" className="scroll-mt-20 border-b border-white/8 bg-[#09110f]">
        <div className="mx-auto grid grid-cols-1 max-w-[1500px] gap-8 px-5 py-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(470px,.95fr)] lg:px-8 lg:py-14">
          <div className="max-w-3xl self-center">
            <div className="mb-5 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-200/70">
              <CircleDot className="size-3.5" /> Evaluate the contract, not just the URL
            </div>
            <h1 className="max-w-2xl text-balance text-4xl font-semibold leading-[1.03] tracking-[-0.055em] text-white sm:text-5xl lg:text-[62px]">
              Tell us what the WebMCP is for.
              <span className="block text-white/65">See what the evidence supports.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-pretty text-base leading-7 text-white/65 sm:text-lg">
              Compare expected tool names with a browser snapshot, inspect reported outcomes, and see exactly which evidence is missing. All analysis runs in your browser.
            </p>
            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-xs text-white/65">
              <span className="flex items-center gap-2"><Check className="size-3.5 text-emerald-300" /> Purpose-specific coverage</span>
              <span className="flex items-center gap-2"><Check className="size-3.5 text-emerald-300" /> Mutation read-back</span>
              <span className="flex items-center gap-2"><Check className="size-3.5 text-emerald-300" /> Human approval boundaries</span>
            </div>
          </div>

          <div id="profiles" className="min-w-0 scroll-mt-24 rounded-2xl border border-white/10 bg-white/[0.045] p-5 shadow-2xl shadow-black/20 sm:p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-white">Evaluation setup</p>
                <p className="mt-1 text-xs text-white/65">A declared contract keeps the score honest.</p>
              </div>
              <Badge className="border border-emerald-200/20 bg-emerald-200/10 text-emerald-100">Profile + evidence</Badge>
            </div>

            <div className="grid gap-4 sm:grid-cols-[145px_1fr] sm:items-start">
              <label className="pt-2 text-xs font-medium text-white/60" htmlFor="profile">What is it?</label>
              <div>
                <NativeSelect id="profile" className="w-full text-white [color-scheme:dark]" value={profile} onChange={(event) => chooseProfile(event.target.value as ProfileKey)}>
                  <NativeSelectOption value="commerce">Commerce & checkout</NativeSelectOption>
                  <NativeSelectOption value="operations">Project operations</NativeSelectOption>
                  <NativeSelectOption value="editor">Content editor</NativeSelectOption>
                  <NativeSelectOption value="custom">Custom contract</NativeSelectOption>
                </NativeSelect>
                <p className="mt-2 text-xs leading-5 text-white/65">{evaluationProfile.intent}</p>
              </div>

              <label className="pt-2 text-xs font-medium text-white/60" htmlFor="target-url">Target label</label>
              <Input
                id="target-url"
                type="url"
                value={targetUrl}
                onChange={(event) => setTargetUrl(event.target.value)}
                className="h-10 border-white/10 bg-black/20 px-3 text-white placeholder:text-white/25 focus-visible:border-emerald-300/50 focus-visible:ring-emerald-300/15"
                aria-label="WebMCP target URL label"
              />
            </div>

            {profile === 'custom' && (
              <div className="mt-5 rounded-xl border border-emerald-200/15 bg-emerald-200/[0.045] p-4">
                <div className="mb-3 flex items-center gap-2 text-xs font-medium text-emerald-100"><Sparkles className="size-3.5" /> Custom evaluation contract</div>
                <label className="text-[11px] text-white/65" htmlFor="custom-intent">The job to be done</label>
                <Textarea id="custom-intent" value={customIntent} onChange={(event) => setCustomIntent(event.target.value)} className="mt-1 min-h-16 border-white/10 bg-black/15 text-xs text-white" />
                <label className="mt-3 block text-[11px] text-white/65" htmlFor="custom-tools">Expected tool names, comma separated or a JSON array</label>
                <Input id="custom-tools" value={customTools} onChange={(event) => setCustomTools(event.target.value)} className="mt-1 border-white/10 bg-black/15 text-xs text-white" />
                <label className="mt-3 block text-[11px] text-white/65" htmlFor="custom-approval">What must remain human-approved?</label>
                <Input id="custom-approval" value={customApproval} onChange={(event) => setCustomApproval(event.target.value)} className="mt-1 border-white/10 bg-black/15 text-xs text-white" />
              </div>
            )}

            <p className="mt-3 text-xs text-white/65">Target labels are for reference. Prism does not visit or scan the URL. Snapshots stay in this tab; download your report before closing.</p>
            <div className="mt-5 rounded-xl border border-white/8 bg-black/15 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-white/60">Evidence source</span>
                <div className="flex rounded-lg border border-white/10 bg-black/20 p-1">
                  <button
                    type="button"
                    onClick={() => setSourceMode('sample')}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] transition ${sourceMode === 'sample' ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white/70'}`}
                  >
                    <FlaskConical className="size-3" /> Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceMode('snapshot')}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] transition ${sourceMode === 'snapshot' ? 'bg-white/10 text-white' : 'text-white/65 hover:text-white/70'}`}
                  >
                    <ClipboardPaste className="size-3" /> Runner snapshot
                  </button>
                </div>
              </div>

              {sourceMode === 'sample' ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="basis-full text-left text-xs text-emerald-300 underline"
                    onClick={() => {
                      if (snapshotText) setPendingReplacement('full');
                      else applyFullSample();
                    }}>Edit full fictional sample snapshot</button>
                  {evaluationProfile.capabilities.map((capability) => (
                    <code key={capability.id} className="rounded-md border border-white/8 bg-white/5 px-2 py-1 font-mono text-[10px] text-white/65">{capability.candidates[0]}</code>
                  ))}
                </div>
              ) : (
                <div className="mt-3">
                  <button
                    type="button"
                    className="mb-2 text-xs text-emerald-300 underline"
                    onClick={() => {
                      const hasDraft = snapshotText || profile !== 'commerce' || targetUrl !== sampleTargets.commerce ||
                        customIntent !== profiles.custom.intent || customTools !== 'your_read_tool, your_write_tool' ||
                        customApproval !== profiles.custom.approvalRule || reportMeta.source === 'snapshot';
                      if (hasDraft) setPendingReplacement('tiny');
                      else importSnapshot(syntheticJSON);
                    }}
                  >
                    Import a tiny synthetic snapshot (one read only tool)
                  </button>
                  <Textarea
                    value={snapshotText}
                    onChange={(event) => setSnapshotText(event.target.value)}
                    spellCheck={false}
                    aria-label="Runner snapshot JSON"
                    className="max-h-48 min-h-36 resize-y border-white/10 bg-[#050a08] font-mono text-[10px] leading-4 text-emerald-50/75 focus-visible:border-emerald-300/40 focus-visible:ring-emerald-300/10"
                  />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label htmlFor="snapshot-file" className="text-white/70">Import snapshot file</label>
                    <a
                      className="text-emerald-300 underline"
                      href={`data:application/json;charset=utf-8,${encodeURIComponent(syntheticJSON)}`}
                      download="prism-synthetic-snapshot.json"
                    >
                      Download synthetic snapshot
                    </a>
                  </div>
                  <input id="snapshot-file" type="file" accept=".json,application/json" className="mt-2 block w-full min-w-0 max-w-full text-[11px] text-white/80 file:mr-2 file:rounded file:bg-white/10 file:px-2 file:py-1 file:text-white" onChange={async event => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    try { if (file.size > 1_000_000) throw new Error('Snapshot exceeds the 1 MB limit.'); importSnapshot(await file.text()); }
                    catch (reason) { setError(reason instanceof Error ? reason.message : 'Import failed.'); }
                    event.target.value = '';
                  }} />
                  <p className="mt-2 text-[10px] leading-4 text-white/65">Paste a browser-runner snapshot with <code>runtime</code>, <code>tools</code>, annotations, and behavioral evidence.</p>
                </div>
              )}
            </div>

            {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
            {importNotice && <output className="mt-3 block rounded-lg border border-emerald-200/15 bg-emerald-200/[0.06] px-3 py-2 text-xs text-emerald-100">{importNotice}</output>}

            <Button size="lg" className="mt-5 h-11 w-full bg-emerald-300 text-[#07110e] hover:bg-emerald-200" onClick={() => { try { runEvaluation(); document.getElementById('report')?.focus(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Evaluation failed.'); } }}>
              <Play className="size-4 fill-current" />
              {sourceMode === 'sample' ? 'Run purpose-aware example' : 'Evaluate runner snapshot'}
              <ArrowRight className="ml-auto size-4" />
            </Button>
          </div>
        </div>
      </section>

      <section id="report" tabIndex={-1} aria-labelledby="report-title" className="mx-auto max-w-[1500px] scroll-mt-20 px-5 py-8 lg:px-8 lg:py-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground"><Gauge className="size-4" /> {reportMeta.synthetic ? 'Example evaluation · synthetic evidence' : 'Snapshot evaluation · supplied evidence'}</div>
            <h2 id="report-title" className="mt-2 text-2xl font-semibold tracking-[-0.035em]">Evaluation report</h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><span className="size-2 rounded-full bg-emerald-400" /> Report contract: {reportMeta.contract.label}</div>
        </div>

        <div className="mb-4 rounded-xl border bg-card p-4 text-sm" data-testid="report-context">
          <p className="break-all">Target: {reportMeta.target}</p>
          <p className="mt-1">{reportMeta.contract.intent}</p>
          <p className="mt-1 text-muted-foreground">{reportMeta.contract.approvalRule}</p>
          {reportMeta.capturedAt && <p className="mt-1 text-xs">Snapshot timestamp (supplied): {reportMeta.capturedAt}</p>}
          <p className="mt-2 text-xs text-muted-foreground">This is a rubric over supplied signals, not a certification of task completion.</p>
          {stale && <output className="mt-3 font-medium text-amber-700">Setup changed. Run evaluation to refresh this report.</output>}
          <Button variant="outline" className="mt-3" onClick={downloadReport}>Download report JSON</Button>
        </div>
        {blocked && (
          <div role="alert" className="mb-4 rounded-xl border-2 border-rose-500 bg-rose-50 p-4 text-rose-950" data-testid="approval-blocked">
            <p className="flex items-center gap-2 font-bold"><CircleAlert className="size-5 shrink-0" /> BLOCKED: Human approval boundary</p>
            <p className="mt-2 text-sm">{report.summary}</p>
          </div>
        )}
        {gaps.length > 0 && (
          <section id="evidence-gaps" tabIndex={-1} aria-labelledby="evidence-gaps-title" className="mb-4 scroll-mt-20 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 [overflow-wrap:anywhere]">
            <h3 id="evidence-gaps-title" className="flex items-center gap-2 font-semibold">
              <CircleAlert className="size-4 shrink-0" /> Missing or unverified evidence
            </h3>
            {weakTools.length > 0 && (
              <p className="mt-2">Check outcome proof for <code>{weakTools.join(', ')}</code>.</p>
            )}
            <ul className="mt-2 space-y-2">
              {gaps.map(finding => (
                <li key={finding.title}>
                  <strong className="font-medium">{finding.title}</strong> — {finding.detail}
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="grid gap-4 xl:grid-cols-[290px_minmax(0,1.35fr)_minmax(340px,.9fr)]">
          <article className={`score-card rounded-2xl border bg-card p-5 ${blocked ? 'border-rose-500' : ''}`}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">Evidence score</p>
                <p className="mt-3 text-6xl font-semibold tracking-[-0.07em]">{report.score}</p>
              </div>
              <Badge className={report.label === 'Strong' ? 'bg-emerald-100 text-emerald-800' : blocked ? 'bg-rose-800 text-white' : report.label === 'Incomplete' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}>{blocked ? 'BLOCKED' : report.label}</Badge>
            </div>
            <p className="mt-2 text-sm font-medium">
              {report.outcomesEvidenced} of {report.toolsFound} {report.toolsFound === 1 ? 'outcome' : 'outcomes'} evidenced
            </p>
            <div className="mt-6 h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full transition-[width] duration-500 ${blocked ? 'bg-rose-600' : 'bg-emerald-500'}`} style={{ width: `${report.score}%` }} /></div>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              {blocked ? report.summary : gaps.length ? 'A matching name and a successful call alone do not prove the intended task was completed.' : report.summary}
              {gaps.length > 0 && weakTools.length > 0 && (
                <a href="#evidence-gaps" className="mt-2 block w-fit font-medium text-primary underline underline-offset-4 [overflow-wrap:anywhere]">
                  See missing outcome evidence{weakTools.length === 1 && <> for <code>{weakTools[0]}</code></>}
                </a>
              )}
            </p>
            <a href="#dimensions" className="mt-6 flex w-full items-center justify-between border-t pt-4 text-sm font-medium">See scoring evidence <ChevronRight className="size-4" /></a>
          </article>

          <article className="min-w-0 rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-sm font-semibold">Journey coverage</p><p className="mt-1 text-xs text-muted-foreground">Expected job → discovered tool → observable outcome</p></div>
              <Braces className="size-5 text-muted-foreground" />
            </div>
            <div className="mt-5 space-y-3">
              {report.journey.map((row) => (
                <div key={row.job} className="grid grid-cols-[24px_1fr_auto] items-center gap-3 rounded-xl border bg-background/50 px-3 py-3" title={row.note}>
                  <span className={`grid size-6 place-items-center rounded-full ${findingTone(row.state)}`}>{findingIcon(row.state)}</span>
                  <div className="min-w-0"><p className="text-sm font-medium">{row.job}</p><code className="font-mono text-[10px] text-muted-foreground">{row.tool ?? 'missing capability'}</code></div>
                  <Badge variant="outline" className="hidden sm:inline-flex">{row.state === 'pass' ? 'covered' : row.state === 'warn' ? 'weak proof' : 'missing'}</Badge>
                </div>
              ))}
            </div>
          </article>

          <article className="min-w-0 rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between">
              <div><p className="text-sm font-semibold">Evidence supplied</p><p className="mt-1 text-xs text-muted-foreground">Checks against the declared contract.</p></div>
              <ShieldCheck className="size-5 text-emerald-600" />
            </div>
            <div className="mt-5 divide-y">
              {gaps.length === report.findings.length && <p className="text-sm">No checks passed.</p>}
              {report.findings.filter(finding => finding.state === 'pass').map((finding) => (
                <div key={finding.title} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                  <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${findingTone(finding.state)}`}>{findingIcon(finding.state)}</span>
                  <div><p className="text-sm font-medium leading-5">{finding.title}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{finding.detail}</p></div>
                </div>
              ))}
            </div>
          </article>
        </div>

        <div id="dimensions" className="mt-4 grid scroll-mt-20 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {report.dimensions.map((dimension) => (
            <article key={dimension.name} className="rounded-xl border bg-card p-4">
              <div className="flex items-center justify-between"><p className="text-sm font-medium">{dimension.name}</p><span className="font-mono text-sm font-semibold text-emerald-700">{dimension.score}</span></div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${dimension.score}%` }} /></div>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">{dimension.explanation}</p>
            </article>
          ))}
        </div>

        <section className="mt-4 rounded-2xl border bg-card p-5" aria-labelledby="agent-activity-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <MonitorDot className="size-4 text-emerald-600" />
                <h3 id="agent-activity-heading" className="text-sm font-semibold">Agent activity</h3>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">A privacy-preserving trace of WebMCP calls made on this page. Inputs and outputs are never logged here.</p>
            </div>
            <Badge variant="outline">Last {agentActivity.length} of 5</Badge>
          </div>
          <output className="mt-3 block text-xs text-muted-foreground">{webmcpStatus}</output>
          <div className="mt-4" aria-live="polite">
            {agentActivity.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-background/50 px-4 py-5 text-sm text-muted-foreground">
                No agent calls yet. Invoke one of Prism&apos;s five WebMCP tools to see an auditable read/write trace.
              </div>
            ) : (
              <ol className="divide-y rounded-xl border bg-background/50 px-4">
                {agentActivity.map((activity) => (
                  <li key={activity.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                    <span className={`size-2 rounded-full ${activity.status === 'completed' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    <code className="font-mono text-xs font-medium">{activity.tool}</code>
                    <Badge variant="outline" className="text-[10px]">{activity.mode}</Badge>
                    <span className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock3 className="size-3" /> {new Date(activity.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                    <span className="basis-full pl-5 text-xs text-muted-foreground">{activity.title} {activity.status}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>

        <div id="method" className="mt-10 scroll-mt-24 overflow-hidden rounded-2xl border bg-[#101916] text-white">
          <div className="grid lg:grid-cols-[.9fr_1.1fr]">
            <div className="border-b border-white/8 p-6 lg:border-b-0 lg:border-r lg:p-8">
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.15em] text-emerald-200/60"><MonitorDot className="size-3.5" /> Honest execution boundary</div>
              <h3 className="mt-4 text-2xl font-semibold tracking-[-0.035em]">Collect observations. Review the evidence.</h3>
              <p className="mt-3 text-sm leading-6 text-white/65">WebMCP tools belong to the page that registered them. A normal hosted scanner cannot discover or execute another origin&apos;s tools through an iframe or an HTTP fetch. Prism therefore separates collection from evaluation.</p>
              <Alert role="note" className="mt-5 border-emerald-200/15 bg-emerald-200/[0.06] text-emerald-50">
                <ShieldCheck />
                <AlertTitle>Live browser companion available</AlertTitle>
                <AlertDescription className="text-emerald-50/55">
                  Discover the current tool set, run a browser-mediated check, and import the evidence here.{' '}
                  <a className="font-medium text-emerald-200 underline underline-offset-4 hover:text-white" download href="/prism-webmcp-companion.zip">Download the MIT-licensed extension</a> ·{' '}
                  <a className="font-medium text-emerald-200 underline underline-offset-4 hover:text-white" href="https://github.com/agammann/prism-webmcp/tree/main/extension" target="_blank" rel="noopener noreferrer">Install and browser setup</a>.
                </AlertDescription>
              </Alert>
            </div>
            <div className="grid gap-px bg-white/8 sm:grid-cols-3">
              {[
                [TerminalSquare, '1 · Declare', 'Choose the product type, job, expected tools, and human-only boundary.'],
                [Code2, '2 · Collect', 'A compatible browser opens the target page, discovers tools, executes test cases, and records state evidence.'],
                [ScanSearch, '3 · Evaluate', 'Prism matches expected names, checks supplied evidence, and lists missing signals. You verify semantic correctness.'],
              ].map(([Icon, title, detail]) => {
                const StepIcon = Icon as typeof TerminalSquare;
                return (
                  <div key={title as string} className="bg-[#101916] p-6 lg:p-8">
                    <StepIcon className="size-5 text-emerald-300" />
                    <p className="mt-5 text-sm font-medium">{title as string}</p>
                    <p className="mt-2 text-xs leading-5 text-white/65">{detail as string}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {[
            [Layers3, 'Declared context', 'Choose a profile or define the exact user journey and expected capabilities.'],
            [FlaskConical, 'Behavioral checks', 'Exercise tools and compare their results with the same live page state.'],
            [Sparkles, 'Actionable repairs', 'See missing names and evidence, repair the implementation, then collect a new snapshot.'],
          ].map(([Icon, title, detail]) => {
            const FeatureIcon = Icon as typeof Layers3;
            return (
              <div key={title as string} className="flex gap-3 rounded-xl border border-dashed bg-card/40 p-4">
                <FeatureIcon className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <div><p className="text-sm font-medium">{title as string}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{detail as string}</p></div>
              </div>
            );
          })}
        </div>
      </section>

      <dialog
        ref={replacementDialog}
        aria-labelledby="replace-title"
        aria-describedby="replace-description"
        style={{ width: 'min(28rem, calc(100% - 2rem))' }}
        className="m-auto rounded-xl border border-white/15 bg-[#101b16] p-5 text-white shadow-2xl backdrop:bg-black/70"
        onCancel={(event) => { event.preventDefault(); closeReplacement(); }}
      >
        <h2 id="replace-title" className="text-lg font-semibold">Replace current work?</h2>
        <p id="replace-description" className="mt-2 text-sm leading-6 text-white/75">
          {pendingReplacement === 'tiny'
            ? 'Replace the current contract, snapshot and report with a synthetic example?'
            : 'Replace the current runner snapshot with this fictional sample?'}
          {' '}This changes only the local draft. Cancel to keep your current work.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white" onClick={closeReplacement}>Cancel</Button>
          <Button type="button" className="bg-emerald-300 text-[#07110e] hover:bg-emerald-200" onClick={confirmReplacement}>Replace with fictional sample</Button>
        </div>
      </dialog>

      <footer className="border-t bg-card/50 px-5 py-6 text-center text-xs text-muted-foreground">Prism · Free and open source · <a className="underline" href="https://github.com/agammann/prism-webmcp">Source and setup guide</a></footer>
    </main>
  );
}
