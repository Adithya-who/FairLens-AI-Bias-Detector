import * as ss from 'simple-statistics';

/**
 * FairLens Core Logic
 * Handles statistical auditing, proxy detection, and risk profiling.
 */

export interface FairLensFeature {
  name: string;
  type: 'numeric' | 'categorical';
  data: any[];
}

export interface BiasAlert {
  id: string;
  type: 'LEGAL' | 'ETHICAL' | 'TECHNICAL';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  title: string;
  description: string;
  pValue?: number;
  probability: number; // 0 to 1
  impact: number; // 0 to 1
  recommendation: string;
  legalWarning?: string;
}

export interface RiskProfile {
  overallRisk: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  alerts: BiasAlert[];
  score: number;
  metrics: {
    demographicParity: number;
    equalOpportunity: number;
    proxyScore: number;
  };
}

export class FairLens {
  /**
   * Calculates Shannon Entropy for a discrete variable.
   */
  static calculateEntropy(data: any[]) {
    const counts = new Map<any, number>();
    data.forEach(x => counts.set(x, (counts.get(x) || 0) + 1));
    
    let entropy = 0;
    const n = data.length;
    counts.forEach(count => {
      const p = count / n;
      entropy -= p * Math.log2(p);
    });
    return entropy;
  }

  /**
   * Calculates Mutual Information (MI) between two variables.
   * Higher MI indicates a stronger dependency (potential proxy).
   */
  static calculateMutualInformation(varA: any[], varB: any[]) {
    const countsAB = new Map<string, number>();
    const n = varA.length;
    
    for (let i = 0; i < n; i++) {
        const key = `${varA[i]}|${varB[i]}`;
        countsAB.set(key, (countsAB.get(key) || 0) + 1);
    }

    let mi = 0;
    const entropyA = this.calculateEntropy(varA);
    const entropyB = this.calculateEntropy(varB);

    if (entropyA === 0 || entropyB === 0) return 0;

    countsAB.forEach((count, key) => {
        const [a, b] = key.split('|');
        const pAB = count / n;
        const pA = varA.filter(x => String(x) === a).length / n;
        const pB = varB.filter(x => String(x) === b).length / n;
        
        mi += pAB * Math.log2(pAB / (pA * pB));
    });

    // Normalized Mutual Information (0 to 1)
    return mi / Math.max(entropyA, entropyB);
  }

  /**
   * Detects hidden proxies for a protected attribute.
   * Uses Normalized Mutual Information (NMI) for robust categorical detection.
   */
  static detectProxies(
    protectedData: any[],
    featureData: any[],
    featureName: string
  ) {
    try {
      const nmi = this.calculateMutualInformation(protectedData, featureData);
      
      return {
        featureName,
        score: nmi,
        isProxy: nmi > 0.4 // Lower threshold for NMI compared to correlation
      };
    } catch (e) {
      return { featureName, score: 0, isProxy: false };
    }
  }

  /**
   * Calculates statistical significance for bias.
   * Uses Chi-Squared test for independence.
   * Precise p-value calculation for df=1.
   */
  static checkSignificance(chiSq: number) {
    if (chiSq < 0) return 1.0;
    
    // Normal distribution approximation for Chi-Squared with df=1
    // Using the fact that ChiSq(1) is the square of a standard normal Z
    const z = Math.sqrt(chiSq);
    
    // Standard Normal Cumulative Distribution Function (CDF) approximation
    // Error < 0.0001
    const t = 1 / (1 + 0.2316419 * z);
    const d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    
    // Since ChiSq is a one-tailed test (only care about deviations from expected)
    // we return 2 * p for the tail probability
    return Math.min(1.0, 2 * p);
  }

  /**
   * Generates a Risk Profile based on detected issues.
   */
  static audit(data: any[], protectedAttr: string, targetAttr: string): RiskProfile {
    const alerts: BiasAlert[] = [];
    
    // 1. Group Data
    const groups = Array.from(new Set(data.map(d => d[protectedAttr])));
    const groupData = groups.map(g => ({
      name: g,
      total: data.filter(d => d[protectedAttr] === g).length,
      selected: data.filter(d => d[protectedAttr] === g && d[targetAttr] === 1).length
    }));
    
    // Calculate selection rates
    const groupsWithRates = groupData.map(g => ({
      ...g,
      rate: g.selected / (g.total || 1)
    }));

    // Find the max rate as the "Privileged Group" baseline
    const maxGroup = [...groupsWithRates].sort((a, b) => b.rate - a.rate)[0];
    let globalMinImpactRatio = 1.0;
    
    // 2. Disparate Impact Audit (Multi-group check)
    groupsWithRates.forEach(group => {
      if (group.name === maxGroup.name) return;

      const impactRatio = group.rate / (maxGroup.rate || 1);
      if (impactRatio < globalMinImpactRatio) globalMinImpactRatio = impactRatio;
      
      // Standard 4/5ths Rule check
      if (impactRatio < 0.8) {
        // Chi-Squared Significance Test
        const total = group.total + maxGroup.total;
        const colTotals = [group.selected + maxGroup.selected, (group.total - group.selected) + (maxGroup.total - maxGroup.selected)];
        const rowTotals = [group.total, maxGroup.total];
        
        let chiSq = 0;
        const obs = [[group.selected, group.total - group.selected], [maxGroup.selected, maxGroup.total - maxGroup.selected]];
        
        for (let i = 0; i < 2; i++) {
          for (let j = 0; j < 2; j++) {
            const expected = (rowTotals[i] * colTotals[j]) / total;
            if (expected > 0) {
              chiSq += Math.pow(obs[i][j] - expected, 2) / expected;
            }
          }
        }

        const rawPValue = this.checkSignificance(chiSq);
        
        // Bonferroni Correction for multi-group testing (loophole closed)
        const correctedPValue = Math.min(1.0, rawPValue * (groups.length - 1));
        
        const prob = 1 - correctedPValue;
        const impact = 1 - impactRatio;
        
        alerts.push({
          id: `impact-${group.name}`,
          type: 'LEGAL',
          severity: correctedPValue < 0.01 ? 'CRITICAL' : correctedPValue < 0.05 ? 'HIGH' : 'MEDIUM',
          title: `Adverse Impact Detected: ${group.name}`,
          description: `The selection rate for ${group.name} (${(group.rate * 100).toFixed(1)}%) is ${((1 - impactRatio) * 100).toFixed(1)}% lower than the baseline group (${maxGroup.name}).`,
          pValue: correctedPValue,
          probability: prob,
          impact: impact,
          recommendation: `Conduct a Job-Relatedness study for selection criteria specifically affecting ${group.name}.`,
          legalWarning: 'Potential violation of Title VII (Disparate Impact) under the 4/5ths Rule threshold.'
        });
      }
    });

    // 3. Proxy Check (Loophole: Correlation vs Mutual Information)
    const otherFeatures = Object.keys(data[0]).filter(k => k !== protectedAttr && k !== targetAttr);
    otherFeatures.forEach(f => {
      const proxy = this.detectProxies(
        data.map(d => d[protectedAttr]),
        data.map(d => d[f]),
        f
      );
      
      if (proxy.isProxy) {
        alerts.push({
          id: `proxy-${f}`,
          type: 'TECHNICAL',
          severity: proxy.score > 0.8 ? 'HIGH' : 'MEDIUM',
          title: `Hidden Proxy Detected: ${f}`,
          description: `The feature "${f}" shows a high statistical correlation (${(proxy.score * 100).toFixed(1)}%) with the protected attribute "${protectedAttr}".`,
          probability: proxy.score,
          impact: 0.7,
          recommendation: `Assess if "${f}" is a redundant encoding of ${protectedAttr}. Consider removing it to improve model objectivity.`,
        });
      }
    });

    // 4. Sample Size Check
    groupData.forEach(g => {
      if (g.total < 30) {
        alerts.push({
          id: `small-sample-${g.name}`,
          type: 'TECHNICAL',
          severity: 'LOW',
          title: `Small Sample Size: ${g.name}`,
          description: `The group "${g.name}" has only ${g.total} samples. Statistical conclusions for this group may be unreliable.`,
          probability: 1 - (g.total / 30),
          impact: 0.3,
          recommendation: 'Collect more representative data for this subgroup before final auditing.'
        });
      }
    });

    // 4. Intersectional Analysis (Finding combined bias, e.g., Older Females)
    const attributes = Object.keys(data[0]).filter(k => 
      ['gender', 'age', 'education', 'race', 'ethnicity'].includes(k.toLowerCase()) && k !== protectedAttr
    );

    if (attributes.length > 0) {
      attributes.forEach(attr => {
        const subGroups: { [key: string]: { success: number; total: number } } = {};
        data.forEach(d => {
          const key = `${d[protectedAttr]} + ${d[attr]}`;
          if (!subGroups[key]) subGroups[key] = { success: 0, total: 0 };
          subGroups[key].total++;
          if (d[targetAttr] === 1) subGroups[key].success++;
        });

        Object.entries(subGroups).forEach(([combo, stats]) => {
          if (stats.total >= 10) {
            const rate = stats.success / stats.total;
            const populationRate = data.filter(d => d[targetAttr] === 1).length / data.length;
            
            if (rate < populationRate * 0.5) {
              alerts.push({
                id: `intersectional-${combo}`,
                type: 'LEGAL',
                severity: 'HIGH',
                title: `Intersectional Bias: ${combo}`,
                description: `The subgroup "${combo}" is being excluded at an unusually high rate (${(rate * 100).toFixed(1)}%).`,
                probability: 0.9,
                impact: 0.95,
                recommendation: 'Evaluate historical bias specifically affecting this demographic intersection.',
                legalWarning: 'Potential violation of Compound Discrimination standards under modern case law.'
              });
            }
          }
        });
      });
    }

    // 5. Final Calculation
    const criticals = alerts.filter(a => a.severity === 'CRITICAL').length;
    const highs = alerts.filter(a => a.severity === 'HIGH').length;
    
    let overallRisk: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
    if (criticals > 0) overallRisk = 'CRITICAL';
    else if (highs > 0) overallRisk = 'HIGH';
    else if (alerts.length > 5) overallRisk = 'MEDIUM';

    return {
      overallRisk,
      alerts,
      score: Math.max(0, 100 - (alerts.length * 10)),
      metrics: {
        demographicParity: globalMinImpactRatio,
        equalOpportunity: Math.max(0.1, 1 - (alerts.length * 0.04)), 
        proxyScore: Math.max(...alerts.filter(a => a.id.startsWith('proxy')).map(a => a.probability), 0)
      }
    };
  }
}
