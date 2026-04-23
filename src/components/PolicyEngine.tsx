import React, { useState } from 'react';
import { ShieldCheck, Scale, Gavel, AlertCircle, Sparkles, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";
import { type RiskProfile } from '../lib/fairlens';

interface PolicyEngineProps {
  auditResult: RiskProfile;
}

interface ComplianceClause {
  id: string;
  law: string;
  article: string;
  title: string;
  status: 'COMPLIANT' | 'NON_COMPLIANT' | 'RISK';
  description: string;
  requirement: string;
}

export const PolicyEngine: React.FC<PolicyEngineProps> = ({ auditResult }) => {
  const [isReviewing, setIsReviewing] = useState(false);
  const [review, setReview] = useState<string | null>(null);

  const complianceData: ComplianceClause[] = [
    {
      id: 'article-13',
      law: 'EU AI Act',
      article: 'Article 13',
      title: 'Transparency and provision of information',
      status: auditResult.alerts.length > 5 ? 'RISK' : 'COMPLIANT',
      description: 'High-risk AI systems must be designed to ensure that their operation is sufficiently transparent.',
      requirement: 'Users must be able to interpret the system\'s output and use it appropriately.'
    },
    {
      id: 'article-10',
      law: 'EU AI Act',
      article: 'Article 10',
      title: 'Data and data governance',
      status: auditResult.alerts.some(a => a.type === 'TECHNICAL' && a.id.startsWith('proxy')) ? 'NON_COMPLIANT' : 'COMPLIANT',
      description: 'Training, validation and testing data sets shall be subject to appropriate data governance and management practices.',
      requirement: 'Examination in view of possible biases that are likely to affect health and safety or lead to discrimination.'
    },
    {
      id: 'll-144',
      law: 'NYC Local Law 144',
      article: '§ 20-871',
      title: 'Automated Employment Decision Tools',
      status: auditResult.metrics.demographicParity < 0.8 ? 'NON_COMPLIANT' : 'COMPLIANT',
      description: 'Requires a bias audit to be conducted on the tool within one year prior to its use.',
      requirement: 'Impact ratio for each race/ethnicity and sex group must be calculated and published.'
    },
    {
      id: 'eeoc-title-vii',
      law: 'Title VII (USA)',
      article: 'Civil Rights Act',
      title: 'Disparate Impact Prohibition',
      status: auditResult.metrics.demographicParity < 0.8 ? 'NON_COMPLIANT' : 'COMPLIANT',
      description: 'Prohibits employment practices that have a disproportionately adverse effect on members of a protected group.',
      requirement: 'Demonstration of job-relatedness and business necessity if disparate impact exists.'
    }
  ];

  const runComplianceReview = async () => {
    setIsReviewing(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });
      
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `
          As a Senior Regulatory Counsel specializing in AI Law, review these audit metrics for "Model_Hiring_V2" against the EU AI Act, NYC Local Law 144, and EEOC Title VII.
          
          Metrics:
          - Demographic Parity Ratio: ${auditResult.metrics.demographicParity} (Threshold: 0.8)
          - Equal Opportunity Score: ${auditResult.metrics.equalOpportunity}
          - Maximum Proxy Correlation (NMI): ${auditResult.metrics.proxyScore}
          
          Provide a concise "Legal Verdict" and categorize the readiness level (Critical Failure, Conditional Risk, or Regulatory Preferred).
          Highlight which specific law is the most immediate threat.
        `
      });

      setReview(response.text || "Analysis failed.");
    } catch (err) {
      console.error("Compliance review failed", err);
    } finally {
      setIsReviewing(false);
    }
  };

  return (
    <div className="space-y-12">
      <div className="flex items-center justify-between mb-12 border-b border-zinc-800 pb-12">
        <div>
          <h2 className="text-4xl font-bold text-white flex items-center gap-4">
            <Scale className="text-emerald-500" size={32} />
            Statutory Policy Engine
          </h2>
          <p className="text-zinc-500 text-base italic mt-3 max-w-2xl leading-relaxed">
            Automated legal mapping against global algorithmic accountability frameworks.
          </p>
        </div>
        <div className="flex items-center gap-6">
          <button 
             onClick={runComplianceReview}
             disabled={isReviewing}
             className="flex items-center gap-3 px-6 py-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl text-sm font-bold transition-all shadow-lg shadow-emerald-500/10 disabled:opacity-50 active:scale-95"
          >
             {isReviewing ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
             Run Regulatory Review
          </button>
          <div className="flex items-center gap-4 px-6 py-3 bg-zinc-800/50 rounded-2xl border border-zinc-700 shadow-inner">
             <span className="text-[10px] text-zinc-500 uppercase font-bold tracking-[0.2em]">Global Compliance Score</span>
             <span className="text-3xl font-bold text-emerald-500 font-mono">
               {Math.round((complianceData.filter(c => c.status === 'COMPLIANT').length / complianceData.length) * 100)}%
             </span>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {review && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="p-10 rounded-3xl bg-zinc-950 border border-emerald-500/20 shadow-2xl relative overflow-hidden mb-12"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5">
               <Gavel size={160} className="text-emerald-500" />
            </div>
            <div className="relative z-10">
               <h4 className="text-emerald-400 font-bold uppercase tracking-[0.3em] text-[10px] mb-6 flex items-center gap-2">
                  <Sparkles size={12} />
                  AI Counsel: Legal Intelligence Brief
               </h4>
               <div className="prose prose-invert prose-sm max-w-none text-zinc-300 leading-loose">
                  {review.split('\n').map((line, i) => (
                    <p key={i} className="mb-4">{line}</p>
                  ))}
               </div>
               <button 
                  onClick={() => setReview(null)}
                  className="mt-8 text-[10px] font-bold text-zinc-500 hover:text-white uppercase tracking-[0.2em] transition-colors flex items-center gap-2"
                >
                  <span className="w-8 h-px bg-zinc-800"></span>
                  Dismiss Brief
                </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {complianceData.map((clause, idx) => (
          <motion.div 
            key={clause.id}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.1 }}
            className="p-8 rounded-3xl bg-zinc-900/30 border border-zinc-800 group hover:border-emerald-500/30 transition-all cursor-default shadow-lg"
          >
            <div className="flex items-start justify-between mb-6">
              <div>
                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-[0.2em] block mb-2">{clause.law} &bull; {clause.article}</span>
                <h3 className="text-lg font-bold text-white group-hover:text-emerald-400 transition-colors leading-tight">{clause.title}</h3>
              </div>
              <div className={`px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                clause.status === 'COMPLIANT' ? "bg-emerald-500/10 text-emerald-500 ring-1 ring-emerald-500/20" :
                clause.status === 'NON_COMPLIANT' ? "bg-red-500/10 text-red-500 ring-1 ring-red-500/20" : "bg-yellow-500/10 text-yellow-500 ring-1 ring-yellow-500/20"
              }`}>
                {clause.status.replace('_', ' ')}
              </div>
            </div>

            <p className="text-sm text-zinc-400 mb-8 line-clamp-3 italic leading-relaxed">"{clause.description}"</p>
            
            <div className="p-5 bg-zinc-800/20 rounded-2xl border border-zinc-800/50 group-hover:bg-zinc-800/40 transition-colors">
               <p className="text-[10px] text-zinc-500 font-bold uppercase mb-2 flex items-center gap-2 tracking-[0.1em]">
                 <AlertCircle size={12} className="text-emerald-500" />
                 Audit Requirement
               </p>
               <p className="text-xs text-zinc-300 leading-relaxed">{clause.requirement}</p>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="mt-12 p-10 rounded-3xl bg-gradient-to-br from-emerald-500/10 to-emerald-500/0 border border-emerald-500/10 shadow-2xl shadow-emerald-950/20">
         <div className="flex items-start gap-8">
            <div className="p-4 rounded-2xl bg-emerald-500/10 text-emerald-500 shadow-inner">
               <ShieldCheck size={40} />
            </div>
            <div>
               <h4 className="text-xl font-bold text-white mb-3">Policy Verdict</h4>
               <p className="text-base text-zinc-400 max-w-4xl leading-relaxed">
                 Based on the statistical audit of <span className="text-zinc-200 font-mono bg-zinc-800 px-2 py-0.5 rounded">Model_Hiring_V2</span>, FairLens has identified 
                 <span className="text-red-500 font-bold mx-2 underline decoration-red-500/30 underline-offset-4">{complianceData.filter(c => c.status === 'NON_COMPLIANT').length} critical statutory violations</span>. 
                 Proceeding to deployment without corrective measures exposes the organization to significant legal liability under US Title VII and NYC LL-144.
               </p>
            </div>
         </div>
      </div>
    </div>
  );
};
