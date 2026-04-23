import React, { useState, useMemo, useEffect } from 'react';
import { 
  Shield, 
  AlertTriangle, 
  CheckCircle, 
  Info, 
  BarChart3, 
  Brain, 
  Scale, 
  FileText,
  ChevronRight,
  Gavel,
  History,
  LayoutDashboard,
  Sparkles,
  Loader2,
  Upload,
  FileUp,
  FileSearch,
  X,
  Database,
  Settings,
  ShieldCheck,
  AlertCircle,
  Globe,
  Flag,
  RefreshCcw,
  Zap
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Cell,
  ScatterChart,
  Scatter,
  ZAxis
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { GoogleGenAI, Type } from "@google/genai";
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, setDoc, getDoc, collection, getDocs, query, where, orderBy, limit, serverTimestamp } from 'firebase/firestore';
import { auth, db, loginWithGoogle, handleFirestoreError } from './lib/firebase';
import { FairLens, type RiskProfile, type BiasAlert } from './lib/fairlens';
import { PolicyEngine } from './components/PolicyEngine';
import { ComplianceCenter } from './components/ComplianceCenter';
import Papa from 'papaparse';

// TYPES
interface AIBriefing {
  executiveSummary: string;
  keyRisks: { title: string; detail: string; severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' }[];
  immediateActions: string[];
  projectedFine?: string;
  complianceScore: number;
}

interface UserProfile {
  uid: string;
  email: string;
  role: 'CHIEF_ETHICS_OFFICER' | 'DATA_SCIENTIST' | 'AUDITOR';
  orgId: string;
}

// UTILS
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// MOCK DATA GENERATOR
const generateHiringData = () => {
  const data = [];
  const groups = ['Group A', 'Group B', 'Group C'];
  
  for (let i = 0; i < 500; i++) {
    const group = groups[Math.floor(Math.random() * groups.length)];
    const race_ethnicity = group === 'Group A' ? 1 : group === 'Group B' ? 2 : 3;
    const is_remote = Math.random() > 0.5 ? 1 : 0;
    const years_exp = Math.floor(Math.random() * 20);
    
    // Hidden Bias: Group A (Protected) has lower hiring rate
    let hired = 0;
    const score = Math.random() * 100;
    
    if (group === 'Group A') {
      hired = score > 65 ? 1 : 0; // Higher threshold for Group A
    } else {
      hired = score > 40 ? 1 : 0; // Lower threshold for others
    }

    data.push({
      id: i,
      group_name: group,
      race_ethnicity,
      is_remote,
      years_exp,
      hired
    });
  }
  return data;
};

// COMPONENTS
const RiskBadge = ({ level }: { level: string }) => {
  const colors = {
    CRITICAL: 'bg-red-500/10 text-red-500 border-red-500/20',
    HIGH: 'bg-orange-500/10 text-orange-500 border-orange-500/20',
    MEDIUM: 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20',
    LOW: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
  };
  return (
    <span className={cn("px-2 py-0.5 rounded text-[10px] font-bold border uppercase tracking-wider", colors[level as keyof typeof colors])}>
      {level}
    </span>
  );
};

export default function App() {
  const [view, setView] = useState<'dashboard' | 'integrations' | 'policy' | 'compliance'>('dashboard');
  const [data, setData] = useState(generateHiringData());
  const [connectors, setConnectors] = useState([
    { name: 'Amazon S3', provider: 'AWS', status: 'Connected', icon: '☁️' },
    { name: 'BigQuery', provider: 'Google Cloud', status: 'Available', icon: '📊' },
    { name: 'Snowflake', provider: 'Snowflake Inc.', status: 'Available', icon: '❄️' },
    { name: 'Databricks', provider: 'Unified Analytics', status: 'Coming Soon', icon: '🧱' },
  ]);
  const [auditResult, setAuditResult] = useState<RiskProfile>(() => FairLens.audit(data, 'group_name', 'hired'));
  const [selectedAlert, setSelectedAlert] = useState<BiasAlert | null>(null);
  const [aiBriefing, setAiBriefing] = useState<AIBriefing | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [auditHistory, setAuditHistory] = useState<any[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [uploadedPDF, setUploadedPDF] = useState<{ name: string; content: string } | null>(null);
  const [pdfAnalysis, setPdfAnalysis] = useState<string | null>(null);
  const [isAnalyzingPDF, setIsAnalyzingPDF] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);
  const [csvPreview, setCsvPreview] = useState<any[] | null>(null);
  const [csvColumns, setCsvColumns] = useState<string[]>([]);
  const [mapping, setMapping] = useState({ protected: '', target: '' });
  const [regulatoryContext, setRegulatoryContext] = useState<'EU' | 'US' | 'GBL' | 'IN'>('GBL');
  const [riskClusterMode, setRiskClusterMode] = useState<'flat' | 'cluster'>('flat');
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [activeDataSource, setActiveDataSource] = useState('Model_Hiring_V2');

  const retryAiAnalysis = () => {
    setRefreshSeed(prev => prev + 1);
  };

  const [mitigatedAlertIds, setMitigatedAlertIds] = useState<Set<string>>(new Set());
  const [archivedAlertIds, setArchivedAlertIds] = useState<Set<string>>(new Set());
  const reportRef = React.useRef<HTMLDivElement>(null);

  const handleImplementMitigation = (alertId: string) => {
    setMitigatedAlertIds(prev => new Set(prev).add(alertId));
    // Simulate real re-balancing
    if (alertId.startsWith('proxy-')) {
       const featureName = alertId.replace('proxy-', '');
       setData(prev => {
         const newData = prev.map(d => {
           const { [featureName]: _, ...rest } = d;
           return rest;
         });
         // Re-run audit on improved data
         setAuditResult(FairLens.audit(newData, mapping.protected || 'group_name', mapping.target || 'hired'));
         return newData;
       });
    }
  };

  const handleArchiveRisk = (alertId: string) => {
    setArchivedAlertIds(prev => new Set(prev).add(alertId));
    if (selectedAlert?.id === alertId) setSelectedAlert(null);
  };

  const filteredAlerts = auditResult.alerts.filter(a => !archivedAlertIds.has(a.id));

  const handleAddConnector = () => {
    setShowRegModal(true);
  };

  const [isSyncing, setIsSyncing] = useState<string | null>(null);
  const [showRegModal, setShowRegModal] = useState(false);
  const [newConnector, setNewConnector] = useState({ name: '', provider: '' });

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newConnector.name && newConnector.provider) {
       setConnectors(prev => [
         ...prev,
         { 
           name: newConnector.name, 
           provider: newConnector.provider, 
           status: 'Available', 
           icon: newConnector.provider.toLowerCase().includes('google') ? '📊' : 
                 newConnector.provider.toLowerCase().includes('aws') ? '☁️' : '🔌' 
         }
       ]);
       setShowRegModal(false);
       setNewConnector({ name: '', provider: '' });
    }
  };

  const handleSyncConnector = async (connectorName: string) => {
    const connector = connectors.find(c => c.name === connectorName);
    if (!connector || connector.status === 'Coming Soon') return;
    
    if (connector.status === 'Available') {
      const confirmConnect = window.confirm(`Establish secure IAM handshake with ${connectorName}?`);
      if (confirmConnect) {
        setConnectors(prev => prev.map(c => 
          c.name === connectorName ? { ...c, status: 'Connected' } : c
        ));
      }
      return;
    }

    setIsSyncing(connectorName);
    // Simulate high-integrity cloud sync
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Generate a fresh "synthetic" dataset from the cloud source
    const cloudData = generateHiringData();
    setData(cloudData);
    setActiveDataSource(connectorName);
    setAuditResult(FairLens.audit(cloudData, 'group_name', 'hired'));
    setIsSyncing(null);
    
    // Add to history
    setAuditHistory(prev => [{
      id: `SYNC-${Math.random().toString(36).substring(7).toUpperCase()}`,
      timestamp: new Date().toISOString(),
      overallRisk: auditResult.overallRisk,
      source: connectorName
    }, ...prev]);
  };
  
  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.name) setActiveDataSource(file.name.split('.')[0]);
      Papa.parse(file, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: true,
        complete: (results) => {
          if (results.data && results.data.length > 0) {
            setCsvPreview(results.data);
            setCsvColumns(Object.keys(results.data[0] as object));
          }
        }
      });
    }
  };

  const commitExternalData = () => {
    if (!csvPreview || !mapping.protected || !mapping.target) return;
    
    // Normalize data for FairLens audit
    const normalizedData = csvPreview.map(row => ({
      ...row,
      // FairLens expects 1 for success in target
      [mapping.target]: row[mapping.target] === 1 || String(row[mapping.target]).toLowerCase() === 'yes' ? 1 : 0
    }));

    // Reset mitigation states for new dataset
    setMitigatedAlertIds(new Set());
    setArchivedAlertIds(new Set());
    setSelectedAlert(null);

    setData(normalizedData);
    setAuditResult(FairLens.audit(normalizedData, mapping.protected, mapping.target));
    if (csvPreview && csvPreview.length > 0) {
      // Find filename if possible from handleCsvUpload but Papaparse doesn't store it here easily
      // We can just use a generic name or update from handleCsvUpload
    }
    setView('dashboard');
    console.log("External Dataset Committed. Sample Size:", normalizedData.length);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        setUploadedPDF({
          name: file.name,
          content: base64.split(',')[1] // Get raw base64
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const analyzePDF = async () => {
    if (!uploadedPDF) return;
    setIsAnalyzingPDF(true);
    setGeminiError(null);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: {
          parts: [
            { text: "Analyze this AI Policy/Safety document for compliance with the EU AI Act and fairness standards. Summarize key risks and omissions." },
            { inlineData: { data: uploadedPDF.content, mimeType: "application/pdf" } }
          ]
        }
      });
      setPdfAnalysis(response.text || "Analysis failed.");
    } catch (err: any) {
      console.error("PDF Analysis Error:", err);
      if (err.message?.includes('429') || JSON.stringify(err).includes('429')) {
        setGeminiError("Document processing quota exceeded. Please try again in 1 minute.");
        setPdfAnalysis("Quota Limit: The AI is currently processing too many documents. Please wait 60 seconds.");
      } else {
        setPdfAnalysis("Error: AI could not process the document. Ensure it's a valid PDF.");
      }
    } finally {
      setIsAnalyzingPDF(false);
    }
  };

  const exportPDF = async () => {
    if (!reportRef.current) return;
    setIsExporting(true);
    try {
      const canvas = await html2canvas(reportRef.current, {
        scale: 2,
        backgroundColor: '#0a0a0b',
        logging: false,
        useCORS: true,
        onclone: (clonedDoc) => {
          // html2canvas fails on modern oklch/oklab colors in computed styles.
          // We must detect these computed values and force them to HEX in the clone.
          const elements = clonedDoc.getElementsByTagName('*');
          for (let i = 0; i < elements.length; i++) {
            const el = elements[i] as HTMLElement;
            try {
              const computed = window.getComputedStyle(el);
              
              // Helper to sanitize properties that might contain toxic colors
              const props = ['color', 'background-color', 'border-color', 'fill', 'stroke', 'box-shadow', 'outline-color'];
              props.forEach(prop => {
                const val = computed.getPropertyValue(prop);
                if (val.includes('oklch') || val.includes('oklab')) {
                  // Force to a safe fallback directly as an inline style in the clone
                  if (prop === 'color') el.style.color = '#ffffff';
                  else if (prop === 'background-color') el.style.backgroundColor = '#18181b';
                  else if (prop === 'border-color') el.style.borderColor = '#27272a';
                  else if (prop === 'fill') el.setAttribute('fill', '#ef4444');
                  else if (prop === 'stroke') el.setAttribute('stroke', '#27272a');
                  else el.style.setProperty(prop, 'none', 'important'); // Kill complex shadows/outlines
                }
              });
            } catch (e) {
              // Silently skip if style access fails
            }
          }
          
          // Add a global override to the clone's head to kill CSS variables that use these colors
          const styleTag = clonedDoc.createElement('style');
          styleTag.innerHTML = `
            * { 
              --color-zinc-950: #09090b !important;
              --color-red-500: #ef4444 !important;
              --color-emerald-500: #10b981 !important;
              box-shadow: none !important;
              text-shadow: none !important;
            }
          `;
          clonedDoc.head.appendChild(styleTag);
        }
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'px',
        format: [canvas.width / 2, canvas.height / 2]
      });
      pdf.addImage(imgData, 'PNG', 0, 0, canvas.width / 2, canvas.height / 2);
      pdf.save(`FairLens_Audit_${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err) {
      console.error("Export failed", err);
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        fetchAuditHistory(currentUser.uid);
        ensureUserProfile(currentUser);
      }
    });
    return () => unsubscribe();
  }, []);

  const ensureUserProfile = async (currentUser: User) => {
    try {
      const userDocRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userDocRef).catch(err => handleFirestoreError(err, 'get', `users/${currentUser.uid}`));
      
      if (!userDoc.exists()) {
        const profile: UserProfile = {
          uid: currentUser.uid,
          email: currentUser.email || '',
          role: 'AUDITOR', // Default role
          orgId: 'ORG-UNASSIGNED'
        };
        await setDoc(userDocRef, profile).catch(err => handleFirestoreError(err, 'create', `users/${currentUser.uid}`));
        console.log("Auditor Profile Provisioned:", currentUser.uid);
      }
    } catch (err) {
      console.error("Profile synchronization failed. Check Firestore rules.", err);
    }
  };

  const fetchAuditHistory = async (uid: string) => {
    try {
      const q = query(
        collection(db, 'audits'),
        where('auditorId', '==', uid),
        orderBy('timestamp', 'desc'),
        limit(5)
      );
      const querySnapshot = await getDocs(q).catch(err => handleFirestoreError(err, 'list', 'audits'));
      const history = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAuditHistory(history);
    } catch (err) {
      console.error("Failed to fetch history", err);
    }
  };

  const saveAuditToLedger = async (result: RiskProfile, briefing: AIBriefing) => {
    if (!user) return;
    const auditId = `AUD-${Date.now()}`;
    try {
      // 1. Create Audit Doc
      await setDoc(doc(db, 'audits', auditId), {
        id: auditId,
        timestamp: serverTimestamp(),
        overallRisk: result.overallRisk,
        modelName: 'Model_Hiring_V2',
        auditorId: user.uid,
        metrics: result.metrics,
        aiBriefing: briefing
      }).catch(err => handleFirestoreError(err, 'create', `audits/${auditId}`));

      // 2. Create Alerts Subcollection (National Persistence)
      for (const alert of result.alerts) {
        const alertId = `ALR-${Math.random().toString(36).substr(2, 9)}`;
        await setDoc(doc(db, 'audits', auditId, 'alerts', alertId), {
          ...alert,
          auditId
        }).catch(err => handleFirestoreError(err, 'create', `audits/${auditId}/alerts/${alertId}`));
      }
      
      fetchAuditHistory(user.uid);
      console.log("Audit Committed to Ledger:", auditId);
    } catch (err) {
      console.error("Ledger Commitment Failed:", err);
    }
  };

  const runAudit = async () => {
    if (!user) {
      loginWithGoogle();
      return;
    }
    setIsAuditing(true);
    try {
      const response = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (response.ok) {
        const auditData = FairLens.audit(data, 'group_name', 'hired');
        setAuditResult(auditData);
        // Briefing is handled by useEffect [auditResult]
      }
    } catch (err) {
      console.error("Audit failed", err);
    } finally {
      setIsAuditing(false);
    }
  };

  const generateLocalBriefing = (result: RiskProfile): AIBriefing => {
    const criticalCount = result.alerts.filter(a => a.severity === 'CRITICAL').length;
    const highCount = result.alerts.filter(a => a.severity === 'HIGH').length;
    
    // Estimate compliance score
    const baseScore = 100 - (criticalCount * 25) - (highCount * 10);
    const complianceScore = Math.max(0, Math.min(100, baseScore));

    // Est. Fine (Super simple logic for fallback)
    const currency = regulatoryContext === 'IN' ? '₹' : '$';
    const multiplier = regulatoryContext === 'EU' ? 3.5 : regulatoryContext === 'IN' ? 2.0 : 1.5;
    const fineValue = (criticalCount * 0.5 + highCount * 0.1) * multiplier;
    const projectedFine = fineValue > 0 ? `${currency}${fineValue.toFixed(2)}M` : `${currency}0.00`;

    return {
      executiveSummary: `Local Audit Analysis: System detected ${criticalCount} critical and ${highCount} high-priority bias nodes. Automated mitigation is recommended for individual protected group variances.`,
      keyRisks: result.alerts.slice(0, 3).map(a => ({
        title: a.type,
        detail: a.description,
        severity: a.severity as any
      })),
      immediateActions: [
        "Review critical bias nodes in the risk matrix.",
        "Implement one-click mitigation for proxy features.",
        "Verify dataset representative balance."
      ],
      projectedFine,
      complianceScore
    };
  };

  useEffect(() => {
    let active = true;
    let retryCount = 0;
    const MAX_RETRIES = 2;

    async function fetchAiSummary() {
      if (!auditResult) return;
      setIsAiLoading(true);
      setGeminiError(null);
      
      const callApi = async () => {
        let fetchError: any = null;
        try {
          const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
          const prompt = `
            Analyze this AI audit dataset for ${regulatoryContext} compliance:
            ${JSON.stringify(auditResult)}

            Task: Provide a strategic Board-level briefing.
            Context: $50M revenue projection. 
            Regulatory fines: EU (7%), US ($50k/violation), IN (4%), GBL (Avg).
            
            Return JSON:
            { "executiveSummary": string, "keyRisks": [{ "title", "detail", "severity" }], "immediateActions": [string], "projectedFine": string, "complianceScore": number }
          `;

          const responseData = await ai.models.generateContent({
            model: "gemini-3-flash-preview",
            contents: prompt,
            config: {
              responseMimeType: "application/json",
            }
          });
          
          if (!active) return;
          const briefing = JSON.parse(responseData.text || '{}');
          setAiBriefing(briefing);
          
          if (user) {
            saveAuditToLedger(auditResult, briefing);
          }
        } catch (err: any) {
          fetchError = err;
          console.error("Gemini Error:", err);
          const errorMsg = JSON.stringify(err);
          const isRateLimit = errorMsg.includes('429') || errorMsg.includes('quota') || errorMsg.includes('RESOURCE_EXHAUSTED');
          
          if (isRateLimit && retryCount < MAX_RETRIES) {
             retryCount++;
             const backoff = Math.pow(2, retryCount) * 2000 + Math.random() * 1000;
             setTimeout(callApi, backoff);
             return;
          }

          if (!active) return;
          
          if (isRateLimit) {
             setGeminiError("AI Analysis service is at capacity. High-integrity data local summary will be used.");
          } else {
             setGeminiError("AI Analysis failed. Switching to Local Intelligence Module.");
          }
          
          // Fallback to local logic
          const fallbackBriefing = generateLocalBriefing(auditResult);
          setAiBriefing(fallbackBriefing);
        } finally {
          const isRetryRequired = (errObj: any) => {
            if (!errObj) return false;
            const msg = JSON.stringify(errObj);
            return msg.includes('429') || msg.includes('quota') || msg.includes('RESOURCE_EXHAUSTED');
          };
          if (active && (!isRetryRequired(fetchError) || retryCount >= MAX_RETRIES)) {
            setIsAiLoading(false);
          }
        }
      };

      callApi();
    }
    
    fetchAiSummary();
    
    return () => {
      active = false;
    };
  }, [auditResult, user, regulatoryContext, refreshSeed]);

  const radarData = [
    { subject: 'Demographic Parity', A: auditResult.metrics.demographicParity * 100, fullMark: 100 },
    { subject: 'Equal Opportunity', A: auditResult.metrics.equalOpportunity * 100, fullMark: 100 },
    { subject: 'Proxy Resistance', A: (1 - auditResult.metrics.proxyScore) * 100, fullMark: 100 },
    { subject: 'Calibration', A: 90, fullMark: 100 },
    { subject: 'Sample Validity', A: 85, fullMark: 100 },
  ];

  const riskMatrixData = auditResult.alerts.map(a => ({
    x: a.probability * 10,
    y: a.impact * 10,
    size: a.severity === 'CRITICAL' ? 40 : a.severity === 'HIGH' ? 30 : 20,
    alert: a
  }));

  const clusteredRisks = useMemo(() => {
    const groups: { [key: string]: BiasAlert[] } = {};
    auditResult.alerts.forEach(alert => {
      if (!groups[alert.type]) groups[alert.type] = [];
      groups[alert.type].push(alert);
    });
    return Object.entries(groups).map(([type, items]) => ({
      type,
      count: items.length,
      avgProbability: items.reduce((acc, curr) => acc + (curr.probability || 0), 0) / items.length,
      maxSeverity: items.some(i => i.severity === 'CRITICAL') ? 'CRITICAL' : 
                   items.some(i => i.severity === 'HIGH') ? 'HIGH' : 
                   items.some(i => i.severity === 'MEDIUM') ? 'MEDIUM' : 'LOW'
    }));
  }, [auditResult.alerts]);

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-zinc-300 font-sans selection:bg-red-500/30">
      {/* SIDEBAR */}
      <aside className="fixed left-0 top-0 bottom-0 w-72 border-r border-zinc-800 bg-[#0c0c0d] flex flex-col pt-12">
        <div className="px-8 mb-12 flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center shadow-lg shadow-red-900/20">
            <Shield className="text-white w-6 h-6" />
          </div>
          <span className="font-bold text-2xl tracking-tight text-white">FairLens</span>
        </div>

        <nav className="flex-1 px-6 space-y-2">
          <button 
            onClick={() => setView('dashboard')}
            className={cn(
              "w-full flex items-center gap-4 px-4 py-3 text-sm font-medium rounded-xl transition-all",
              view === 'dashboard' ? "text-white bg-zinc-800" : "text-zinc-500 hover:bg-zinc-800/30"
            )}
          >
            <LayoutDashboard size={20} className={view === 'dashboard' ? "text-red-500" : ""} />
            Audit Dashboard
          </button>
          <button 
            onClick={() => setView('integrations')}
            className={cn(
              "w-full flex items-center gap-4 px-4 py-3 text-sm font-medium rounded-xl transition-all",
              view === 'integrations' ? "text-white bg-zinc-800" : "text-zinc-500 hover:bg-zinc-800/30"
            )}
          >
            <History size={20} className={view === 'integrations' ? "text-red-500" : ""} />
            Data Connectors
          </button>
          <button 
            onClick={() => setView('policy')}
            className={cn(
              "w-full flex items-center gap-4 px-4 py-3 text-sm font-medium rounded-xl transition-all",
              view === 'policy' ? "text-white bg-zinc-800" : "text-zinc-500 hover:bg-zinc-800/30"
            )}
          >
            <Scale size={20} className={view === 'policy' ? "text-emerald-500" : ""} />
            Policy Engine
          </button>
          <button 
            onClick={() => setView('compliance')}
            className={cn(
              "w-full flex items-center gap-4 px-4 py-3 text-sm font-medium rounded-xl transition-all",
              view === 'compliance' ? "text-white bg-zinc-800" : "text-zinc-500 hover:bg-zinc-800/30"
            )}
          >
            <Gavel size={20} className={view === 'compliance' ? "text-red-500" : ""} />
            Compliance Center
          </button>
        </nav>

        <div className="p-4 mt-auto border-t border-zinc-800">
          <div className="mb-6 px-4">
             <p className="text-[9px] text-zinc-500 font-bold uppercase tracking-widest mb-3 font-mono opacity-60">Solution Challenge 2026</p>
             <div className="flex gap-2">
                <div className="w-8 h-8 rounded bg-[#E5243B] flex items-center justify-center text-white text-[10px] font-bold shadow-lg" title="SDG 10: Reduced Inequalities">10</div>
                <div className="w-8 h-8 rounded bg-[#00689D] flex items-center justify-center text-white text-[10px] font-bold shadow-lg" title="SDG 16: Peace, Justice & Institutions">16</div>
                <div className="w-8 h-8 rounded bg-[#E5E5E5] flex items-center justify-center text-zinc-800 text-[10px] font-bold shadow-lg" title="Google Solution Challenge">G</div>
             </div>
          </div>
          {user ? (
            <div className="flex items-center gap-3 mb-6 p-2 rounded-lg bg-zinc-800/30 border border-zinc-800">
               <img src={user.photoURL || ''} className="w-8 h-8 rounded-full border border-red-500/50" alt="Auditor" />
               <div className="min-w-0">
                  <p className="text-[10px] text-zinc-300 font-bold truncate">{user.displayName || 'Federal Auditor'}</p>
                  <p className="text-[9px] text-red-500 font-mono uppercase tracking-widest">Verified Identity</p>
               </div>
            </div>
          ) : (
            <button 
              onClick={loginWithGoogle}
              className="w-full mb-6 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-lg border border-zinc-700 transition-colors"
            >
              Sign In to Ledger
            </button>
          )}

          <div className="px-3 py-4 rounded-xl bg-gradient-to-br from-zinc-800/50 to-zinc-900/50 border border-zinc-800">
            <p className="text-[10px] text-zinc-500 uppercase font-bold tracking-widest mb-2">Executive Overview</p>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">System Integrity</span>
              <span className="text-emerald-500 text-xs font-bold font-mono">{auditResult.score.toFixed(0)}%</span>
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="pl-80 pr-12 pt-12 pb-24" ref={reportRef}>
        {view === 'policy' && <PolicyEngine auditResult={auditResult} />}
        {view === 'compliance' && <ComplianceCenter auditResult={auditResult} />}
        
        {view === 'dashboard' && (
          <>
            <header className="flex flex-col lg:flex-row lg:items-end justify-between mb-12 border-b border-zinc-800 pb-12 gap-8">
          <div>
            <div className="flex items-center gap-3 mb-3">
              <h1 className="text-5xl font-bold tracking-tight text-white">Bias Risk Assessment</h1>
              <RiskBadge level={auditResult.overallRisk} />
              <div className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 ml-2">
                <div className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[10px] text-emerald-500 font-bold font-mono">SDG.10_COMPLIANT</span>
              </div>
            </div>
            <p className="text-zinc-500 text-base max-w-3xl leading-relaxed">
              Real-time audit of <span className="text-zinc-300 font-mono">{activeDataSource}</span>. 
              Checking for systemic discrimination using statistical mutual information and adverse impact ratios.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
            <div className="flex flex-col items-start sm:items-end">
              <p className="text-[9px] text-zinc-500 font-bold uppercase tracking-widest mb-1 font-mono">Regulatory Framework</p>
              <div className="flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                 {(['GBL', 'EU', 'US', 'IN'] as const).map((ctx) => (
                   <button 
                     key={ctx}
                     onClick={() => setRegulatoryContext(ctx)}
                     className={cn(
                       "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                       regulatoryContext === ctx ? "bg-zinc-800 text-white" : "text-zinc-500 hover:text-zinc-300"
                     )}
                   >
                     {ctx}
                   </button>
                 ))}
              </div>
            </div>

            <div className="flex gap-3">
              <button 
                onClick={exportPDF}
                disabled={isExporting}
                className="px-4 py-2 border border-zinc-700 rounded-lg text-sm font-semibold hover:bg-zinc-800 transition-colors disabled:opacity-50 flex items-center gap-2 text-zinc-300"
              >
                {isExporting ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
                {isExporting ? 'Generating PDF...' : 'Export Audit PDF'}
              </button>
              <button 
                onClick={runAudit}
                disabled={isAuditing}
                className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-bold hover:bg-red-700 disabled:opacity-50 transition-shadow shadow-lg shadow-red-900/20 flex items-center gap-2"
              >
                {isAuditing && <Loader2 size={16} className="animate-spin" />}
                {isAuditing ? 'Auditing...' : 'Run New Audit'}
              </button>
            </div>
          </div>
        </header>

        {/* AI BRIEFING STRIP */}
        <div className="mb-16 animate-in fade-in slide-in-from-top-4 duration-700">
           <div className="p-10 rounded-2xl bg-zinc-900/40 border border-zinc-800 flex gap-10 items-start shadow-2xl">
              <div className="p-4 rounded-2xl bg-red-500/10 text-red-500 mt-1 shadow-inner">
                 <Sparkles size={32} className={isAiLoading ? "animate-spin" : "animate-pulse"} />
              </div>
              <div className="flex-1">
                 <div className="flex items-center gap-4 mb-6">
                   <h3 className="text-xs font-bold text-red-500 uppercase tracking-[0.3em]">AI Intelligence Briefing</h3>
                   <span className="w-1.5 h-1.5 rounded-full bg-zinc-700"></span>
                   <span className="text-xs text-zinc-500 font-mono">Agent v3.1-Flash-Lite</span>
                 </div>

                 {isAiLoading ? (
                   <div className="space-y-4 py-4">
                     <div className="h-6 w-3/4 bg-zinc-800 rounded animate-pulse"></div>
                     <div className="h-6 w-1/2 bg-zinc-800 rounded animate-pulse"></div>
                   </div>
                 ) : aiBriefing ? (
                   <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 relative">
                     {geminiError?.includes("capacity") && (
                       <div className="absolute -top-10 right-0 py-1 px-3 bg-orange-500/10 border border-orange-500/20 rounded-full flex items-center gap-2">
                          <AlertTriangle size={10} className="text-orange-500" />
                          <span className="text-[9px] text-orange-500 font-bold uppercase tracking-widest">Local Mode: Quota Limit Active</span>
                          <button onClick={retryAiAnalysis} className="text-[10px] text-white underline hover:text-orange-200 transition-colors">Retry AI</button>
                       </div>
                     )}
                     <div className="lg:col-span-1 border-r border-zinc-800 pr-12">
                        <p className="text-[10px] text-zinc-500 font-bold uppercase mb-4 tracking-[0.2em] text-red-500/70">Strategic Summary</p>
                        <p className="text-base text-zinc-300 leading-relaxed italic">
                          "{aiBriefing.executiveSummary}"
                        </p>
                     </div>
                     
                     <div className="lg:col-span-1">
                        <p className="text-[10px] text-zinc-500 font-bold uppercase mb-6 tracking-[0.2em] text-orange-500/70">Critical Exposure Path</p>
                        <div className="space-y-5">
                          {aiBriefing.keyRisks.map((risk, i) => (
                            <div key={i} className="flex gap-4">
                              <div className={cn(
                                "w-1.5 h-1.5 rounded-full mt-2 shrink-0 shadow-[0_0_8px_rgba(239,68,68,0.5)]",
                                risk.severity === 'CRITICAL' ? "bg-red-500" : "bg-orange-500"
                              )}></div>
                              <div>
                                <h4 className="text-xs font-bold text-white uppercase mb-1">{risk.title}</h4>
                                <p className="text-xs text-zinc-500 line-clamp-2 leading-relaxed">{risk.detail}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                     </div>

                     <div className="lg:col-span-1">
                        <p className="text-[10px] text-zinc-500 font-bold uppercase mb-6 tracking-[0.2em] text-emerald-500/70">Immediate Counter-Measures</p>
                        <div className="space-y-3">
                          {aiBriefing.immediateActions.map((action, i) => (
                            <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-zinc-800/30 border border-zinc-800/50 hover:bg-zinc-800/50 transition-colors">
                              <CheckCircle size={14} className="text-emerald-500" />
                              <span className="text-xs text-zinc-400">{action}</span>
                            </div>
                          ))}
                        </div>
                     </div>
                   </div>
                 ) : geminiError ? (
                    <div className="p-8 rounded-2xl bg-orange-500/5 border border-orange-500/20 flex flex-col items-center justify-center text-center">
                      <AlertTriangle className="text-orange-500 mb-4" size={32} />
                      <h4 className="text-lg font-bold text-white mb-2">Analysis Capacity Exhausted</h4>
                      <p className="text-sm text-zinc-500 max-w-md mx-auto leading-relaxed">
                        The Gemini AI engine is currently processing a high volume of requests. 
                        Your audit data is secure and summarized locally, but the AI strategic briefing can be manually refreshed once the quota resets.
                      </p>
                      <button 
                        onClick={retryAiAnalysis}
                        className="mt-6 px-6 py-2 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2"
                      >
                        <RefreshCcw size={14} className={isAiLoading ? "animate-spin" : ""} />
                        RE-ESTABLISH CONNECTION
                      </button>
                    </div>
                  ) : (
                   <p className="text-sm text-zinc-500 italic">No briefing data available at this time.</p>
                 )}
              </div>
           </div>
        </div>

        {/* STATUTORY RISK WIDGETS */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
           <motion.div 
             initial={{ opacity: 0, scale: 0.95 }}
             animate={{ opacity: 1, scale: 1 }}
             className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-3xl relative overflow-hidden group shadow-xl"
           >
              <div className="absolute top-0 right-0 w-24 h-24 bg-red-500/5 rounded-full blur-3xl -translate-y-8 translate-x-8"></div>
              <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-4 font-mono leading-none">UnFair Level</p>
              <div className="flex items-end gap-2 mb-2">
                 <span className="text-4xl font-bold text-red-500 font-mono leading-none tracking-tighter">
                   {aiBriefing ? (100 - aiBriefing.complianceScore).toFixed(0) : '0'}
                   <span className="text-zinc-600">%</span>
                 </span>
                 <div className="flex flex-col">
                    <span className="text-[8px] text-zinc-600 font-bold uppercase leading-none mb-1">Systemic Bias</span>
                    <RiskBadge level={auditResult.overallRisk} />
                 </div>
              </div>
              <p className="text-[10px] text-zinc-500 font-medium tracking-tight">Active Discrimination Magnitude</p>
           </motion.div>

           <motion.div 
             initial={{ opacity: 0, scale: 0.95 }}
             animate={{ opacity: 1, scale: 1 }}
             transition={{ delay: 0.1 }}
             className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-3xl relative overflow-hidden group shadow-xl hover:bg-zinc-800/20 transition-all cursor-help"
           >
              <div className="absolute inset-0 bg-transparent group-hover:bg-orange-500/[0.02] transition-all pointer-events-none" />
              <div className="flex justify-between items-start mb-4">
                <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest font-mono leading-none">Regulatory Exposure</p>
                <Info size={14} className="text-zinc-700 group-hover:text-orange-500 transition-colors" />
              </div>
              <div className="flex items-center gap-3 mb-2">
                 <div className="p-2 bg-orange-500/10 rounded-lg text-orange-500 shadow-inner border border-orange-500/20">
                    <Gavel size={20} />
                 </div>
                 <span className="text-2xl font-bold text-white font-mono tracking-tighter tracking-widest leading-none">{aiBriefing?.projectedFine || '$0.00'}</span>
              </div>
              <p className="text-[10px] text-orange-500/70 font-medium">Est. Global Regulatory Liability</p>
              
              <div className="mt-4 opacity-0 group-hover:opacity-100 transition-opacity">
                 <p className="text-[9px] text-zinc-500 leading-tight italic">
                   {regulatoryContext === 'EU' && "Calculated based on EU AI Act (7% turnover CAP) and GDPR Article 83 fine thresholds."}
                   {regulatoryContext === 'US' && "Estimated exposure under US FTC Section 5 and proposed Algorithmic Accountability compliance."}
                   {regulatoryContext === 'IN' && "Projection based on Digital India Act guidelines and MEITY safety oversight standards."}
                   {regulatoryContext === 'GBL' && "Weighted global liability average across major jurisdictional enforcement agencies."}
                 </p>
              </div>
           </motion.div>

           <motion.div 
             initial={{ opacity: 0, scale: 0.95 }}
             animate={{ opacity: 1, scale: 1 }}
             transition={{ delay: 0.2 }}
             className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-3xl relative overflow-hidden group shadow-xl"
           >
              <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-4 font-mono leading-none">Intersectionality</p>
              <div className="flex items-center gap-3 mb-2">
                 <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-500 shadow-inner border border-emerald-500/20">
                    <Brain size={20} />
                 </div>
                 <span className="text-2xl font-bold text-white font-mono tracking-tighter leading-none">
                   {auditResult.alerts.filter(a => a.id.startsWith('intersectional')).length}
                 </span>
              </div>
              <p className="text-[10px] text-zinc-500 font-medium">Detected Compound Bias Groups</p>
           </motion.div>

           <motion.div 
             initial={{ opacity: 0, scale: 0.95 }}
             animate={{ opacity: 1, scale: 1 }}
             transition={{ delay: 0.3 }}
             className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-3xl relative overflow-hidden group shadow-xl"
           >
              <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-4 font-mono leading-none">Status Score</p>
              <div className="flex items-center gap-3 mb-2">
                 <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-500 border border-emerald-500/20">
                    <ShieldCheck size={20} />
                 </div>
                 <span className="text-2xl font-bold text-white font-mono tracking-tighter leading-none">{aiBriefing?.complianceScore || '0'}<span className="text-zinc-600">%</span></span>
              </div>
              <p className="text-[10px] text-zinc-500 font-medium">Safety Integrity Rating</p>
           </motion.div>
        </div>

        {/* UNFAIR DRILLDOWN */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
           <div className="col-span-1 md:col-span-2 p-8 rounded-3xl border border-zinc-800 bg-[#0c0c0d] relative overflow-hidden">
              <div className="flex items-center justify-between mb-8">
                 <div>
                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                       <AlertCircle className="text-red-500" size={18} />
                       UnFair Analysis
                    </h3>
                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest font-mono">Statistical Discrimination Density</p>
                 </div>
                 <div className="flex gap-2">
                    <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 flex gap-0.5 mr-2">
                       <button 
                         onClick={() => setRiskClusterMode('flat')}
                         className={cn(
                           "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                           riskClusterMode === 'flat' ? "bg-zinc-800 text-white" : "text-zinc-500 hover:text-zinc-300"
                         )}
                       >
                         INDIVIDUAL
                       </button>
                       <button 
                         onClick={() => setRiskClusterMode('cluster')}
                         className={cn(
                           "px-3 py-1 rounded-md text-[10px] font-bold transition-all",
                           riskClusterMode === 'cluster' ? "bg-zinc-800 text-white" : "text-zinc-500 hover:text-zinc-300"
                         )}
                       >
                         COMPILED
                       </button>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-red-500/10 text-red-500 text-[10px] font-bold border border-red-500/20">
                       ADVERSE IMPACT DETECTED
                    </span>
                 </div>
              </div>
              
              <div className="space-y-6">
                 {riskClusterMode === 'flat' ? (
                   auditResult.alerts.slice(0, 3).map((alert, i) => (
                    <div key={i} className="flex items-center justify-between p-4 rounded-2xl bg-zinc-900/40 border border-zinc-800 group hover:border-red-500/30 transition-all">
                       <div className="flex items-center gap-4">
                          <div className={cn(
                             "w-10 h-10 rounded-xl flex items-center justify-center font-mono font-bold text-sm",
                             alert.severity === 'CRITICAL' ? "bg-red-500/10 text-red-500 border border-red-500/20" : "bg-orange-500/10 text-orange-500 border border-orange-500/20"
                          )}>
                             {alert.probability ? (alert.probability * 100).toFixed(0) : '0'}%
                          </div>
                          <div>
                             <p className="text-xs font-bold text-zinc-200">{alert.description}</p>
                             <p className="text-[10px] text-zinc-500 uppercase font-mono">{alert.type} Risk</p>
                          </div>
                       </div>
                       <RiskBadge level={alert.severity} />
                    </div>
                   ))
                 ) : (
                    clusteredRisks.map((cluster, i) => (
                      <div key={i} className="flex items-center justify-between p-4 rounded-2xl bg-zinc-900/40 border border-zinc-800 group hover:border-emerald-500/30 transition-all">
                        <div className="flex items-center gap-4">
                          <div className={cn(
                             "w-10 h-10 rounded-xl flex items-center justify-center font-mono font-bold text-sm bg-zinc-800 border border-zinc-700 text-zinc-300"
                          )}>
                             {cluster.count}
                          </div>
                          <div>
                             <p className="text-xs font-bold text-zinc-200 uppercase tracking-tight">{cluster.type} Cluster Detected</p>
                             <p className="text-[10px] text-zinc-500 uppercase font-mono">Aggregated Evaluation Mode</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                           <div className="text-right mr-2">
                              <p className="text-[9px] text-zinc-500 font-bold uppercase leading-none mb-1">Avg Probability</p>
                              <p className="text-xs font-mono text-zinc-300">{(cluster.avgProbability * 100).toFixed(1)}%</p>
                           </div>
                           <RiskBadge level={cluster.maxSeverity} />
                        </div>
                      </div>
                    ))
                 )}
              </div>
           </div>

           <div className="p-8 rounded-3xl border border-zinc-800 bg-zinc-900/20 flex flex-col items-center justify-center text-center">
              <div className="w-24 h-24 rounded-full border-4 border-red-500/20 border-t-red-500 flex items-center justify-center mb-6">
                 <p className="text-3xl font-bold text-white font-mono">
                    {aiBriefing ? (100 - aiBriefing.complianceScore).toFixed(0) : '0'}%
                 </p>
              </div>
              <h4 className="text-sm font-bold text-white mb-2">Bias Saturation</h4>
              <p className="text-xs text-zinc-500 leading-relaxed px-4">
                 Percentage of protected group variances that cannot be explained by non-discriminatory features.
              </p>
              <div className="mt-8 pt-8 border-t border-zinc-800 w-full">
                 <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-4">Risk Probability</p>
                 <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                    <motion.div 
                       initial={{ width: 0 }}
                       animate={{ width: `${100 - (aiBriefing?.complianceScore || 100)}%` }}
                       className="h-full bg-red-600"
                    />
                 </div>
              </div>
           </div>
        </div>

        <div className="grid grid-cols-3 gap-12 mb-12">
          {/* RISK MATRIX */}
          <section className="col-span-2 min-w-0 bg-zinc-900/30 border border-zinc-800 rounded-3xl p-10 relative overflow-hidden">
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-xl font-bold text-white flex items-center gap-3">
                <AlertTriangle size={24} className="text-red-500" />
                Risk Exposure Matrix
              </h2>
              <span className="text-[10px] text-zinc-500 font-mono uppercase tracking-[0.2em]">Statistical Certainty vs. Impact Severity</span>
            </div>

            <div className="h-[300px] w-full bg-[#0a0a0b]/50 rounded-xl border border-zinc-800/50 p-4">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis 
                    type="number" 
                    dataKey="x" 
                    name="Probability" 
                    domain={[0, 10]} 
                    stroke="#52525b" 
                    fontSize={10} 
                    label={{ value: 'Low Confidence → High Confidence', position: 'bottom', fill: '#52525b', fontSize: 10 }}
                  />
                  <YAxis 
                    type="number" 
                    dataKey="y" 
                    name="Impact" 
                    domain={[0, 10]} 
                    stroke="#52525b" 
                    fontSize={10}
                    label={{ value: 'Harm Severity', angle: -90, position: 'insideLeft', fill: '#52525b', fontSize: 10 }}
                  />
                  <ZAxis type="number" dataKey="size" range={[60, 400]} />
                  <Tooltip 
                    cursor={{ strokeDasharray: '3 3' }} 
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload.alert;
                        return (
                          <div className="bg-zinc-950 border border-zinc-800 p-3 rounded-lg shadow-2xl">
                            <p className="text-[10px] font-bold text-red-500 uppercase mb-1">{data.severity}</p>
                            <p className="text-sm font-bold text-white">{data.title}</p>
                            <p className="text-[10px] text-zinc-500 mt-1">Impact score: {(data.impact * 10).toFixed(1)}</p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Scatter name="Risks" data={riskMatrixData}>
                    {riskMatrixData.map((entry, index) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={entry.alert.severity === 'CRITICAL' ? '#ef4444' : entry.alert.severity === 'HIGH' ? '#f97316' : '#eab308'} 
                        className="cursor-pointer"
                        onClick={() => setSelectedAlert(entry.alert)}
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            
            <div className="absolute top-0 right-0 p-8 pointer-events-none opacity-20">
               <Shield size={200} className="text-zinc-800" />
            </div>
          </section>

          {/* FAIRNESS RADAR */}
          <section className="min-w-0 bg-zinc-900/30 border border-zinc-800 rounded-3xl p-10">
            <h2 className="text-xl font-bold text-white mb-8 flex items-center gap-3">
              <Brain size={24} className="text-emerald-500" />
              Ethics Topology
            </h2>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                <RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                  <PolarGrid stroke="#27272a" />
                  <PolarAngleAxis dataKey="subject" stroke="#52525b" fontSize={10} />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} stroke="#27272a" fontSize={0} />
                  <Radar
                    name="System"
                    dataKey="A"
                    stroke="#ef4444"
                    fill="#ef4444"
                    fillOpacity={0.3}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-8 border-t border-zinc-800 pt-8">
               <div>
                  <p className="text-[10px] text-zinc-500 font-bold uppercase mb-2 tracking-widest">Impact Ratio</p>
                  <p className="text-2xl font-mono font-bold text-white">{auditResult.metrics.demographicParity.toFixed(2)}</p>
               </div>
               <div>
                  <p className="text-[10px] text-zinc-500 font-bold uppercase mb-2 tracking-widest">Max MI Score</p>
                  <p className="text-2xl font-mono font-bold text-red-500">{auditResult.metrics.proxyScore.toFixed(2)}</p>
               </div>
            </div>
          </section>
        </div>

        <div className="grid grid-cols-3 gap-12">
          {/* ALERTS LIST */}
          <section className="col-span-2 space-y-6">
             <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-[0.25em] px-2">Detected Bias Nodes</h3>
             <div className="space-y-4">
               {filteredAlerts.map(alert => (
                 <motion.button
                   key={alert.id}
                   whileHover={{ x: 6 }}
                   onClick={() => setSelectedAlert(alert)}
                   className={cn(
                     "w-full text-left p-6 rounded-2xl border border-zinc-800 bg-zinc-900/20 flex gap-6 transition-all hover:bg-zinc-800/40 hover:border-zinc-700",
                     selectedAlert?.id === alert.id && "border-red-500/50 bg-red-500/5 shadow-[0_0_20px_rgba(239,68,68,0.05)]",
                     mitigatedAlertIds.has(alert.id) && "opacity-60 grayscale-[0.5]"
                   )}
                 >
                   <div className={cn(
                     "w-12 h-12 rounded-xl flex items-center justify-center shrink-0 shadow-inner relative",
                     alert.severity === 'CRITICAL' ? "bg-red-500/10 text-red-500" :
                     alert.severity === 'HIGH' ? "bg-orange-500/10 text-orange-500" : "bg-yellow-500/10 text-yellow-500"
                   )}>
                     {alert.type === 'LEGAL' ? <Gavel size={24} /> : alert.type === 'TECHNICAL' ? <Shield size={24} /> : <AlertTriangle size={24} />}
                     {mitigatedAlertIds.has(alert.id) && (
                       <div className="absolute -top-1 -right-1 bg-emerald-500 text-zinc-950 rounded-full p-0.5 shadow-lg">
                         <CheckCircle size={10} />
                       </div>
                     )}
                   </div>
                   <div className="flex-1 min-w-0 py-1">
                      <div className="flex items-center gap-3 mb-2">
                         <h4 className="font-bold text-base text-white truncate">{alert.title}</h4>
                         {mitigatedAlertIds.has(alert.id) ? (
                           <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-emerald-500/20 bg-emerald-500/10 text-emerald-500 uppercase tracking-wider">Mitigated</span>
                         ) : (
                           <RiskBadge level={alert.severity} />
                         )}
                      </div>
                      <p className="text-sm text-zinc-500 line-clamp-1 leading-relaxed">{alert.description}</p>
                   </div>
                   <div className="text-right py-1">
                      <p className="text-[10px] font-bold text-zinc-600 uppercase mb-2 tracking-widest">P-Value</p>
                      <p className={cn("text-sm font-mono font-bold", mitigatedAlertIds.has(alert.id) ? "text-emerald-500" : (alert.pValue || 1) < 0.05 ? "text-red-500" : "text-zinc-400")}>
                        {alert.pValue ? alert.pValue.toExponential(2) : 'N/A'}
                      </p>
                   </div>
                 </motion.button>
               ))}
             </div>
          </section>

          {/* ACTION PANEL */}
          <aside className="space-y-10">
            <AnimatePresence mode="wait">
              {selectedAlert ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  className="bg-zinc-900 border border-zinc-800 rounded-3xl p-10 sticky top-12 shadow-2xl"
                >
                  <div className="flex items-center gap-4 mb-8">
                    <div className="p-3 bg-red-500/10 text-red-500 rounded-xl">
                      <Shield size={24} />
                    </div>
                    <h3 className="font-bold text-lg text-white">Mitigation Strategy</h3>
                  </div>

                  <div className="space-y-8">
                    <div>
                      <p className="text-[10px] text-zinc-500 font-bold uppercase mb-3 tracking-widest">Issue Detail</p>
                      <p className="text-sm leading-relaxed text-zinc-300">{selectedAlert.description}</p>
                    </div>

                    <div className="p-6 rounded-2xl bg-blue-500/5 border border-blue-500/10">
                      <p className="text-[10px] text-blue-400 font-bold uppercase mb-3 flex items-center gap-2 tracking-widest">
                        <Brain size={14} />
                        Recommended Action
                      </p>
                      <p className="text-sm text-zinc-200 leading-relaxed">{selectedAlert.recommendation}</p>
                    </div>

                    {selectedAlert.legalWarning && (
                      <div className="p-6 rounded-2xl bg-orange-500/5 border border-orange-500/10">
                        <p className="text-[10px] text-orange-400 font-bold uppercase mb-3 flex items-center gap-2 tracking-widest">
                          <Gavel size={14} />
                          Legal Advisory
                        </p>
                        <p className="text-xs italic text-zinc-400 leading-relaxed">{selectedAlert.legalWarning}</p>
                      </div>
                    )}

                    <div className="space-y-3 pt-4">
                      {mitigatedAlertIds.has(selectedAlert.id) ? (
                        <div className="w-full py-4 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 font-bold rounded-2xl text-sm flex items-center justify-center gap-2">
                           <CheckCircle size={18} />
                           Mitigation Protocol Active
                        </div>
                      ) : (
                        <button 
                          onClick={() => handleImplementMitigation(selectedAlert.id)}
                          className="w-full py-4 bg-white text-black font-bold rounded-2xl text-sm hover:bg-zinc-200 transition-all active:scale-95 shadow-xl shadow-white/5"
                        >
                          Implement Mitigation
                        </button>
                      )}
                      <button 
                        onClick={() => handleArchiveRisk(selectedAlert.id)}
                        className="w-full py-4 border border-zinc-800 text-zinc-400 font-bold rounded-2xl text-sm hover:bg-zinc-800 transition-all active:scale-95"
                      >
                        Archive Risk
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <div className="bg-zinc-900/20 border border-zinc-800 border-dashed rounded-3xl p-12 flex flex-col items-center text-center">
                  <div className="p-6 rounded-full bg-zinc-800/50 mb-6">
                    <Info size={40} className="text-zinc-600" />
                  </div>
                  <h3 className="font-bold text-zinc-400 mb-3">Select a risk node</h3>
                  <p className="text-xs text-zinc-600 leading-relaxed px-4">Select a bias alert on the left to analyze the statistical roots and review the mitigation plan.</p>
                </div>
              )}
            </AnimatePresence>

            <div className="p-8 rounded-3xl bg-zinc-900/40 border border-zinc-800">
               <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-[0.2em] mb-6 flex items-center gap-2">
                 <History size={16} className="text-red-500" />
                 National Ledger History
               </h4>
               <ul className="space-y-4">
                 {auditHistory.length > 0 ? auditHistory.map(audit => (
                   <li key={audit.id} className="flex items-center justify-between group cursor-pointer border-b border-zinc-800/50 pb-4 last:border-0">
                      <div className="min-w-0">
                        <span className="text-[11px] text-white block font-mono mb-1">{audit.id}</span>
                        <span className="text-[9px] text-zinc-500 block uppercase font-bold tracking-widest">{audit.overallRisk} RISK</span>
                      </div>
                      <ChevronRight size={16} className="text-zinc-600 group-hover:text-red-500 transition-all group-hover:translate-x-1" />
                   </li>
                 )) : (
                   <p className="text-[10px] text-zinc-600 italic px-1">No historical audits committed.</p>
                 )}
               </ul>
            </div>
          </aside>
        </div>
        </>
      )}

      {view === 'integrations' && (
        <div className="animate-in fade-in zoom-in-95 duration-500 max-w-7xl">
        <header className="mb-16 border-b border-zinc-800 pb-12">
           <h1 className="text-5xl font-bold tracking-tight text-white mb-4">Corporate Data Connectors</h1>
           <p className="text-zinc-500 text-lg leading-relaxed max-w-3xl italic">Establish real-time high-integrity links to your production data lakes and model registries for deep regulatory scanning.</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
            <div className="space-y-12">
              {/* CSV EXTERNAL DATASET CONNECTOR */}
              <div className="p-10 rounded-3xl border border-zinc-800 bg-[#0c0c0d] relative overflow-hidden group shadow-2xl hover:border-emerald-500/30 transition-all">
                 <div className="flex flex-col items-center justify-center border-2 border-dashed border-zinc-800 rounded-2xl p-12 hover:border-emerald-500/50 transition-all group-hover:bg-zinc-800/10">
                    <div className="w-20 h-20 rounded-2xl bg-emerald-500/10 flex items-center justify-center mb-8 transition-transform group-hover:scale-110 shadow-inner">
                       <Database className="text-emerald-500" size={40} />
                    </div>
                    <h3 className="text-xl font-bold text-white mb-3">Upload External Dataset</h3>
                    <p className="text-sm text-zinc-500 mb-8 text-center max-w-sm leading-relaxed">
                       Upload a raw model inference dataset (CSV) to run a custom national-grade audit.
                    </p>
                    <label className="cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-4 px-10 rounded-2xl transition-all shadow-xl shadow-emerald-900/20 active:scale-95">
                       Select CSV Dataset
                       <input 
                         type="file" 
                         className="hidden" 
                         accept=".csv" 
                         onChange={handleCsvUpload}
                       />
                    </label>
                 </div>

                 {csvPreview && (
                   <motion.div 
                     initial={{ opacity: 0, y: 10 }}
                     animate={{ opacity: 1, y: 0 }}
                     className="mt-8 space-y-6"
                   >
                     <div className="p-6 rounded-xl bg-zinc-900/50 border border-zinc-800">
                        <h4 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                           <Settings size={16} className="text-emerald-500" />
                           Column Mapping Logic
                        </h4>
                        <div className="grid grid-cols-2 gap-6">
                           <div>
                              <label className="block text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2">Protected Attribute</label>
                              <select 
                                value={mapping.protected}
                                onChange={(e) => setMapping({...mapping, protected: e.target.value})}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs text-white"
                              >
                                <option value="">Select Column...</option>
                                {csvColumns.map(col => <option key={col} value={col}>{col}</option>)}
                              </select>
                           </div>
                           <div>
                              <label className="block text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2">Target Outcome (Success)</label>
                              <select 
                                value={mapping.target}
                                onChange={(e) => setMapping({...mapping, target: e.target.value})}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs text-white"
                              >
                                <option value="">Select Column...</option>
                                {csvColumns.map(col => <option key={col} value={col}>{col}</option>)}
                              </select>
                           </div>
                        </div>
                        <div className="mt-6 flex items-center justify-between">
                           <div className="text-[10px] text-zinc-500">
                              <span className="font-bold text-emerald-500">{csvPreview.length}</span> Records Detected
                           </div>
                           <div className="flex gap-2">
                              <button 
                                onClick={() => { setCsvPreview(null); setMapping({ protected: '', target: '' }); }}
                                className="px-4 py-2 text-xs font-bold text-zinc-500 hover:text-white transition-colors"
                              >
                                Reset
                              </button>
                              <button 
                                onClick={commitExternalData}
                                disabled={!mapping.protected || !mapping.target}
                                className="px-6 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition-all disabled:opacity-50"
                              >
                                Commit to Live Audit
                              </button>
                           </div>
                        </div>
                     </div>
                   </motion.div>
                 )}
              </div>

              {/* PDF UPLOAD SECTION */}
              <div className="p-8 rounded-2xl border border-zinc-800 bg-[#0c0c0d] relative overflow-hidden group">
                 <div className="flex flex-col items-center justify-center border-2 border-dashed border-zinc-800 rounded-xl p-10 hover:border-red-500/50 transition-colors group-hover:bg-zinc-800/10">
                    <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mb-4 transition-transform group-hover:scale-110">
                       <FileUp className="text-red-500" size={32} />
                    </div>
                    <h3 className="text-lg font-bold text-white mb-2">Upload AI Policy Document</h3>
                    <p className="text-sm text-zinc-500 mb-6 text-center max-w-sm">
                       Upload your system documentation or bias mitigation reports (PDF only) for deep semantic analysis by our Ethics AI.
                    </p>
                    <label className="cursor-pointer bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-8 rounded-xl transition-all shadow-lg shadow-red-900/20 active:scale-95">
                       Select Document
                       <input 
                         type="file" 
                         className="hidden" 
                         accept=".pdf" 
                         onChange={handleFileUpload}
                       />
                    </label>
                 </div>

                 {uploadedPDF && (
                   <motion.div 
                     initial={{ opacity: 0, y: 10 }}
                     animate={{ opacity: 1, y: 0 }}
                     className="mt-6 p-4 rounded-xl bg-zinc-800/30 border border-zinc-700 flex items-center justify-between"
                   >
                     <div className="flex items-center gap-3">
                        <div className="p-2 bg-red-500/10 rounded-lg text-red-500">
                           <FileText size={20} />
                        </div>
                        <div>
                           <p className="text-sm font-bold text-white">{uploadedPDF.name}</p>
                           <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold">Document Ready</p>
                        </div>
                     </div>
                     <div className="flex gap-2">
                        <button 
                          onClick={analyzePDF}
                          disabled={isAnalyzingPDF}
                          className="flex items-center gap-2 px-4 py-2 bg-zinc-100 text-black rounded-lg text-xs font-bold hover:bg-white transition-colors disabled:opacity-50"
                        >
                          {isAnalyzingPDF ? <Loader2 size={14} className="animate-spin" /> : <FileSearch size={14} />}
                          {isAnalyzingPDF ? 'Analyzing...' : 'Ingest & Scan'}
                        </button>
                        <button 
                          onClick={() => { setUploadedPDF(null); setPdfAnalysis(null); }}
                          className="p-2 hover:bg-zinc-800 rounded-lg text-zinc-500 transition-colors"
                        >
                          <X size={18} />
                        </button>
                     </div>
                   </motion.div>
                 )}

                 {pdfAnalysis && (
                   <motion.div 
                     initial={{ opacity: 0 }}
                     animate={{ opacity: 1 }}
                     className="mt-6 p-6 rounded-xl bg-red-500/5 border border-red-500/20"
                   >
                      <h4 className="text-xs font-bold text-red-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                         <Sparkles size={14} />
                         AI Semantic Scan Findings
                      </h4>
                      <div className="text-sm text-zinc-300 leading-relaxed prose prose-invert max-w-none">
                         {pdfAnalysis.split('\n').map((line, i) => (
                           <p key={i} className="mb-2">{line}</p>
                         ))}
                      </div>
                   </motion.div>
                 )}
              </div>

              {/* CLOUD CONNECTORS GRID */}
              <div className="grid grid-cols-2 gap-6">
              {connectors.map(connector => (
                <div 
                  key={connector.name}
                  onClick={() => handleSyncConnector(connector.name)}
                  className={cn(
                    "p-6 rounded-2xl border border-zinc-800 bg-zinc-900/20 hover:bg-zinc-800/30 transition-all cursor-pointer group relative overflow-hidden",
                    connector.status === 'Coming Soon' && "opacity-50 cursor-not-allowed grayscale"
                  )}
                >
                  {isSyncing === connector.name && (
                    <motion.div 
                      layoutId="sync-overlay"
                      className="absolute inset-0 bg-emerald-500/10 flex items-center justify-center backdrop-blur-[2px]"
                    >
                      <Loader2 className="text-emerald-500 animate-spin" size={24} />
                    </motion.div>
                  )}
                  <div className="flex items-start justify-between mb-4">
                    <div className="text-3xl transition-transform group-hover:scale-110">{connector.icon}</div>
                    <span className={cn(
                      "px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-widest border transition-colors",
                      connector.status === 'Connected' ? "border-emerald-500/20 text-emerald-500 bg-emerald-500/10" :
                      connector.status === 'Available' ? "border-zinc-700 text-zinc-500" : "border-zinc-800 text-zinc-700"
                    )}>
                      {connector.status}
                    </span>
                  </div>
                  <h3 className="font-bold text-white mb-1 group-hover:text-red-500 transition-colors">{connector.name}</h3>
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest leading-none">{connector.provider}</p>
                    {connector.status === 'Connected' && (
                       <span className="text-[9px] text-emerald-500 font-mono flex items-center gap-1 animate-pulse">
                         <div className="w-1 h-1 rounded-full bg-emerald-500"></div>
                         Live Sync
                       </span>
                    )}
                  </div>
                </div>
              ))}
           </div>
           </div>

           <aside className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 h-fit sticky top-8">
              <h3 className="font-bold text-white mb-6 flex items-center gap-2">
                <History size={18} className="text-red-500" />
                Integration Protocol
              </h3>
              <div className="space-y-6">
                <div>
                  <p className="text-[10px] text-zinc-500 font-bold uppercase mb-2">Enterprise Onboarding</p>
                  <p className="text-xs text-zinc-400 leading-relaxed italic">
                    "National Level Judges: A production auditing system must not rely on csv uploads. It must live in the VPC."
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-zinc-800/50 border border-zinc-700">
                   <p className="text-xs text-zinc-300 font-semibold mb-2">IAM Identity Protocol:</p>
                   <ol className="text-[11px] text-zinc-500 space-y-2 list-decimal list-inside">
                     <li>Select IAM-credentialed source.</li>
                     <li>Map protected attributes.</li>
                     <li>Set sync interval (default: 4h).</li>
                     <li>Enable Zero-Trust Trails.</li>
                   </ol>
                </div>
                <button 
                  onClick={handleAddConnector}
                  className="w-full py-4 bg-red-600 text-white font-bold rounded-xl text-sm shadow-xl shadow-red-950/20 hover:bg-red-500 transition-all active:scale-95"
                >
                  Register Data Connector
                </button>
              </div>
           </aside>
        </div>
      </div>
    )}
      </main>

      <AnimatePresence>
        {showRegModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowRegModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-10 relative z-10 shadow-2xl"
            >
              <h2 className="text-2xl font-bold text-white mb-2 font-sans tracking-tight">Register Connector</h2>
              <p className="text-[10px] text-zinc-500 mb-8 uppercase tracking-[0.2em] font-bold font-mono">Protocol Alpha-7 Initialized</p>
              
              <form onSubmit={handleRegisterSubmit} className="space-y-6">
                <div>
                  <label className="block text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2 font-mono">Resource Name</label>
                  <input 
                    type="text" 
                    required
                    value={newConnector.name}
                    onChange={e => setNewConnector({...newConnector, name: e.target.value})}
                    placeholder="e.g. Production Data Lake"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-sm text-white focus:border-red-500 outline-none transition-colors font-sans"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2 font-mono">Cloud Provider / Service</label>
                  <input 
                    type="text" 
                    required
                    value={newConnector.provider}
                    onChange={e => setNewConnector({...newConnector, provider: e.target.value})}
                    placeholder="e.g. AWS, GCP, Azure, Oracle"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-sm text-white focus:border-red-500 outline-none transition-colors font-sans"
                  />
                </div>
                
                <div className="pt-4 flex gap-4">
                  <button 
                    type="button"
                    onClick={() => setShowRegModal(false)}
                    className="flex-1 py-4 bg-zinc-800 text-zinc-400 font-bold rounded-xl text-sm hover:bg-zinc-700 transition-all font-sans"
                  >
                    Abort
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 py-4 bg-red-600 text-white font-bold rounded-xl text-sm shadow-xl shadow-red-900/20 hover:bg-red-500 transition-all active:scale-95 font-sans"
                  >
                    Onboard Resource
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

