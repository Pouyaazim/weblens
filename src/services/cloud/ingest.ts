import type { AnalysisResult } from '@/types/analysis';
import { cloudConfig, cloudPost } from './api';

export async function ingestAnalysis(result: AnalysisResult, startedAt: string): Promise<void> {
  if (!cloudConfig().ready) return;
  const finishedAt = new Date().toISOString();
  await cloudPost('ingest', {
    analysis: {
      id: result.id,
      url: result.url,
      startedAt,
      finishedAt,
      durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt)),
      status: 'success',
      overallScore: result.scores.overall,
      technicalScore: result.scores.technicalSeo,
      contentScore: result.scores.contentQuality,
      geoScore: result.scores.geoReadiness,
      metadataScore: result.scores.metadata,
      severityCounts: result.summary,
      engineSummary: { title: result.title, passed: result.summary.passed, failed: result.summary.failed, warnings: result.summary.warnings },
      issues: result.issues.slice(0, 80).map((issue) => ({
        checkId: issue.checkId,
        title: issue.title,
        category: issue.category,
        severity: issue.severity,
        status: issue.status,
        description: issue.description,
        recommendation: issue.recommendation,
        evidence: issue.evidence.slice(0, 6),
        priority: issue.priority,
      })),
    },
  });
}

export async function ingestFailure(url: string, message: string, startedAt: string): Promise<void> {
  if (!cloudConfig().ready || !url) return;
  await cloudPost('ingest', {
    analysis: {
      id: crypto.randomUUID(),
      url,
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: 0,
      status: 'failed',
      errorCode: 'analysis-failed',
      errorMessage: message.slice(0, 300),
      issues: [],
    },
  });
}
