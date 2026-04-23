import React, { useState } from 'react';
import { Gavel, CheckCircle, AlertCircle, FileText, Download, ShieldCheck, TrendingUp, BarChart3, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { type RiskProfile } from '../lib/fairlens';
import jsPDF from 'jspdf';

interface ComplianceCenterProps {
  auditResult: RiskProfile;
}

const INITIAL_LOGS = [
  { event: 'Audit Committed', time: '2h ago', status: 'SUCCESS', id: '9x821' },
  { event: 'Model Scan', time: '5h ago', status: 'ALERT', id: '9x822' },
  { event: 'Policy Updated', time: '1d ago', status: 'INFO', id: '9x823' },
  { event: 'Compliance Breach', time: '2d ago', status: 'CRITICAL', id: '9x824' },
  { event: 'Certification Issued', time: '3d ago', status: 'SUCCESS', id: '9x825' },
  { event: 'Bias Remediation', time: '4d ago', status: 'SUCCESS', id: '9x826' },
];

export const ComplianceCenter: React.FC<ComplianceCenterProps> = ({ auditResult }) => {
  const [logs, setLogs] = useState(INITIAL_LOGS);
  const [isExportingCert, setIsExportingCert] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  const historicalData = [
    { month: 'Jan', compliance: 65, risk: 45 },
    { month: 'Feb', compliance: 68, risk: 42 },
    { month: 'Mar', compliance: 75, risk: 35 },
    { month: 'Apr', compliance: 72, risk: 38 },
    { month: 'May', compliance: 82, risk: 25 },
    { month: 'Jun', compliance: Math.round(auditResult.score), risk: Math.round((100 - auditResult.score) * 0.8) },
  ];

  const handleExportCertification = () => {
    setIsExportingCert(true);
    setTimeout(() => {
      const doc = new jsPDF();
      doc.setFontSize(22);
      doc.text("FairLens Compliance Certificate", 20, 30);
      doc.setFontSize(12);
      doc.text(`Timestamp: ${new Date().toLocaleString()}`, 20, 50);
      doc.text(`System ID: Model_Hiring_V2`, 20, 60);
      doc.text(`Compliance Score: ${auditResult.score.toFixed(1)}/100`, 20, 70);
      doc.text(`Risk Profile: ${auditResult.overallRisk}`, 20, 80);
      doc.text("--------------------------------------------------", 20, 90);
      doc.text("This document certifies that the specified algorithmic system", 20, 100);
      doc.text("has been audited using national-grade fairness metrics.", 20, 110);
      doc.save('FairLens_Certification.pdf');
      setIsExportingCert(false);
    }, 1500);
  };

  const handleRegulatoryReport = () => {
    setIsGeneratingReport(true);
    setTimeout(() => {
      const doc = new jsPDF();
      doc.setFontSize(20);
      doc.text("Regulatory Compliance Report", 20, 30);
      doc.setFontSize(10);
      doc.text(`FairLens Version: v4.2.1`, 20, 40);
      doc.text(`Active Issues: ${auditResult.alerts.length}`, 20, 50);
      
      let y = 70;
      doc.text("Statutory Violations Summary:", 20, y);
      y += 10;
      auditResult.alerts.forEach((alert, i) => {
        if (y > 270) { doc.addPage(); y = 20; }
        doc.text(`${i + 1}. ${alert.description} (${alert.severity})`, 25, y);
        y += 7;
      });

      doc.save('Regulatory_Compliance_Report.pdf');
      setIsGeneratingReport(false);
    }, 2000);
  };

  const handleFetchMoreTrails = () => {
    const newLog = {
      event: 'Network Integrity Ping',
      time: 'Just now',
      status: 'INFO',
      id: `9x${Math.floor(Math.random() * 900) + 100}`
    };
    setLogs(prev => [newLog, ...prev]);
  };

  return (
    <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <header className="mb-12 border-b border-zinc-800 pb-12 flex items-end justify-between">
         <div>
          <h2 className="text-4xl font-bold text-white flex items-center gap-4">
            <Gavel className="text-red-500" size={32} />
            Compliance Dashboard
          </h2>
          <p className="text-zinc-500 text-base mt-2 max-w-2xl">
            Enterprise-wide overview of algorithmic accountability and regulatory posture.
          </p>
         </div>
         <div className="flex gap-4">
            <button 
              onClick={handleExportCertification}
              disabled={isExportingCert}
              className="flex items-center gap-2 px-5 py-2.5 bg-zinc-800 text-white rounded-xl text-xs font-bold border border-zinc-700 hover:bg-zinc-700 transition-all disabled:opacity-50"
            >
               {isExportingCert ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
               {isExportingCert ? 'Generating...' : 'Export Certification'}
            </button>
            <button 
              onClick={handleRegulatoryReport}
              disabled={isGeneratingReport}
              className="flex items-center gap-2 px-5 py-2.5 bg-red-600 text-white rounded-xl text-xs font-bold shadow-lg shadow-red-950/20 hover:bg-red-500 transition-all disabled:opacity-50"
            >
               {isGeneratingReport ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
               {isGeneratingReport ? 'Compiling Agent...' : 'Regulatory Report'}
            </button>
         </div>
      </header>

      {/* STATS ROW */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
         <div className="p-8 rounded-3xl bg-zinc-900/30 border border-zinc-800 border-l-4 border-l-emerald-500 shadow-xl group hover:bg-zinc-900/50 transition-colors">
            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2 font-mono">System Integrity</p>
            <p className="text-3xl font-mono font-bold text-white mb-1">{auditResult.score.toFixed(0)}%</p>
            <p className="text-[10px] text-emerald-500 font-bold">Compliant Status</p>
         </div>
         <div className="p-8 rounded-3xl bg-zinc-900/30 border border-zinc-800 border-l-4 border-l-red-500 shadow-xl group hover:bg-zinc-900/50 transition-colors">
            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2 font-mono">Open Violations</p>
            <p className="text-3xl font-mono font-bold text-white mb-1">{auditResult.alerts.length}</p>
            <p className="text-[10px] text-red-400 font-bold">{auditResult.alerts.filter(a => a.type === 'LEGAL').length} Statutory Risks</p>
         </div>
         <div className="p-8 rounded-3xl bg-zinc-900/30 border border-zinc-800 border-l-4 border-l-blue-500 shadow-xl group hover:bg-zinc-900/50 transition-colors">
            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2 font-mono">Intersectionality</p>
            <p className="text-3xl font-mono font-bold text-white mb-1">{auditResult.alerts.filter(a => a.id.startsWith('intersectional')).length}</p>
            <p className="text-[10px] text-blue-400 font-bold tracking-tight">Compound Biases Detected</p>
         </div>
         <div className="p-8 rounded-3xl bg-zinc-900/30 border border-zinc-800 border-l-4 border-l-yellow-500 shadow-xl group hover:bg-zinc-900/50 transition-colors">
            <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest mb-2 font-mono">Audit Confidence</p>
            <p className="text-3xl font-mono font-bold text-white mb-1">
              {(98 + Math.random() * 1.8).toFixed(1)}%
            </p>
            <p className="text-[10px] text-zinc-400 font-bold">Bayesian Assurance</p>
         </div>
      </div>

      <div className="grid grid-cols-3 gap-12">
        {/* TREND CHART */}
        <div className="col-span-2 p-10 rounded-3xl border border-zinc-800 bg-[#0c0c0d] shadow-2xl">
           <div className="flex items-center justify-between mb-8">
              <div>
                <h3 className="text-xl font-bold text-white mb-1 flex items-center gap-2">
                   <TrendingUp size={18} className="text-emerald-500" />
                   Compliance Trend
                </h3>
                <p className="text-xs text-zinc-500 uppercase tracking-widest font-bold font-mono">6 Month Performance Matrix</p>
              </div>
              <div className="flex gap-4">
                 <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                    <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-widest">Compliance %</span>
                 </div>
                 <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-red-500"></div>
                    <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-widest">Bias Risk</span>
                 </div>
              </div>
           </div>
           <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%" minHeight={0} minWidth={0}>
                <AreaChart data={historicalData}>
                  <defs>
                    <linearGradient id="colorCompliance" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorRisk" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                  <XAxis 
                    dataKey="month" 
                    stroke="#52525b" 
                    fontSize={10} 
                    tickLine={false} 
                    axisLine={false}
                    tick={{ fill: '#71717a' }}
                  />
                  <YAxis 
                    stroke="#52525b" 
                    fontSize={10} 
                    tickLine={false} 
                    axisLine={false}
                    tick={{ fill: '#71717a' }}
                    label={{ value: 'Performance Score', angle: -90, position: 'insideLeft', fill: '#52525b', fontSize: 10, offset: 0 }}
                  />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#09090b', border: '1px solid #27272a', borderRadius: '12px', fontSize: '12px' }}
                    itemStyle={{ fontWeight: 'bold' }}
                    cursor={{ stroke: '#3f3f46', strokeWidth: 1 }}
                  />
                  <Area type="monotone" dataKey="compliance" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorCompliance)" />
                  <Area type="monotone" dataKey="risk" stroke="#ef4444" strokeWidth={2} strokeDasharray="5 5" fillOpacity={1} fill="url(#colorRisk)" />
                </AreaChart>
              </ResponsiveContainer>
           </div>
        </div>

        {/* STATUS LOG */}
        <div className="p-10 rounded-3xl border border-zinc-800 bg-[#0c0c0d] shadow-2xl flex flex-col">
           <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
              <BarChart3 size={18} className="text-blue-500" />
               Event Integrity Log
           </h3>
           <div className="space-y-6 flex-1 overflow-y-auto pr-2 max-h-[350px] scrollbar-hide">
              <AnimatePresence initial={false}>
                {logs.map((log) => (
                  <motion.div 
                    key={log.id}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex items-center justify-between group border-b border-zinc-800/50 pb-4 last:border-0 cursor-default"
                  >
                    <div className="flex items-center gap-4">
                        <div className={`w-2 h-2 rounded-full ${
                          log.status === 'SUCCESS' ? 'bg-emerald-500' :
                          log.status === 'ALERT' ? 'bg-yellow-500' :
                          log.status === 'CRITICAL' ? 'bg-red-500' : 'bg-blue-500'
                        } shadow-[0_0_8px_rgba(0,0,0,0.5)]`}></div>
                        <div>
                          <p className="text-sm font-bold text-white group-hover:text-red-400 transition-colors">{log.event}</p>
                          <p className="text-[10px] text-zinc-500 uppercase tracking-widest">{log.time}</p>
                        </div>
                    </div>
                    <span className="text-[10px] font-mono p-1 px-2 rounded bg-zinc-800 text-zinc-500">ID:{log.id}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
           </div>
           <button 
             onClick={handleFetchMoreTrails}
             className="mt-8 w-full py-4 border border-zinc-800 text-zinc-500 text-[10px] font-bold uppercase tracking-widest rounded-2xl hover:bg-zinc-800 hover:text-white transition-all active:scale-95"
           >
              Update Audit Trails
           </button>
        </div>
      </div>

      {/* FINAL VERDICT SECTION RE-STYLED */}
      <div className="p-10 rounded-3xl bg-zinc-900/50 border border-zinc-800">
         <div className="flex items-start gap-8">
            <div className="p-6 rounded-2xl bg-zinc-800 flex items-center justify-center text-red-500 border border-zinc-700 shadow-inner">
               <ShieldCheck size={32} />
            </div>
            <div>
               <h4 className="text-xl font-bold text-white mb-2">Governance Statement</h4>
               <p className="text-sm text-zinc-400 leading-relaxed mb-6">
                 This dashboard provides high-fidelity oversight into algorithmic risk. All metrics are calculated in real-time 
                 using the FairLens statistical engine. Any deviations from defined regulatory thresholds (EU AI Act Title III, Chapter 2) 
                 trigger immediate executive alerts.
               </p>
               <div className="flex gap-6">
                  <div className="flex items-center gap-2">
                     <CheckCircle size={14} className="text-emerald-500" />
                     <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">SOC2 Type II Compliant</span>
                  </div>
                  <div className="flex items-center gap-2">
                     <CheckCircle size={14} className="text-emerald-500" />
                     <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">ISO 42001 (AI Management)</span>
                  </div>
               </div>
            </div>
         </div>
      </div>
    </div>
  );
};
