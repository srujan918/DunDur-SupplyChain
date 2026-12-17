import { NextRequest, NextResponse } from 'next/server'
import {
  buildInventoryDashboard,
  buildRuleFallbackBrief,
} from '@/lib/inventoryEngine'
import { getStatusLabel } from '@/lib/labels'
import { readStore } from '@/lib/serverStore'

export const dynamic = 'force-dynamic'

interface BriefContent {
  headline: string
  priorities: [string, string, string]
  sustainabilityNote: string
}

interface BriefResponsePayload {
  source: 'local-llm' | 'rule-fallback'
  model: string
  latencyMs: number
  generatedAt: string
  brief: BriefContent
}

function getLlmConfig() {
  const baseUrl = (
    process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:8000/v1'
  ).replace(/\/+$/, '')
  const defaultModel = process.env.LOCAL_LLM_MODEL || 'qwen2.5-3b-instruct'
  return { baseUrl, defaultModel }
}

function stripMarkdownFences(raw: string): string {
  let text = raw.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text)
  if (fenced) {
    text = fenced[1].trim()
  }
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1)
  }
  return text
}

function parseBriefJson(raw: string): BriefContent | null {
  try {
    const cleaned = stripMarkdownFences(raw)
    const parsed: unknown = JSON.parse(cleaned)
    if (!parsed || typeof parsed !== 'object') return null

    const obj = parsed as Record<string, unknown>
    const headline =
      typeof obj.headline === 'string' && obj.headline.trim()
        ? obj.headline.trim()
        : null
    const sustainabilityNote =
      typeof obj.sustainabilityNote === 'string' && obj.sustainabilityNote.trim()
        ? obj.sustainabilityNote.trim()
        : null

    if (!headline || !sustainabilityNote || !Array.isArray(obj.priorities)) {
      return null
    }

    const cleanPriorities = obj.priorities
      .map((p) => (typeof p === 'string' ? p.trim() : ''))
      .filter((p) => p.length > 0)

    if (cleanPriorities.length === 0) return null
    while (cleanPriorities.length < 3) {
      cleanPriorities.push('Monitor remaining regional branches for variance.')
    }

    return {
      headline,
      priorities: [
        cleanPriorities[0],
        cleanPriorities[1],
        cleanPriorities[2],
      ],
      sustainabilityNote,
    }
  } catch {
    return null
  }
}

export async function GET(): Promise<NextResponse> {
  const { baseUrl } = getLlmConfig()
  try {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    })
    if (!res.ok) {
      return NextResponse.json({ online: false, activeModel: null }, { status: 200 })
    }
    const data = (await res.json()) as {
      data?: Array<{ id?: string }>
    }
    const rawId = data?.data?.[0]?.id
    const activeModel =
      typeof rawId === 'string' && rawId.trim()
        ? rawId.split(/[\\/]/).pop() ?? rawId
        : 'qwen2.5-3b-instruct'
    return NextResponse.json({ online: true, activeModel }, { status: 200 })
  } catch {
    return NextResponse.json({ online: false, activeModel: null }, { status: 200 })
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let focusItemId: string | undefined
  try {
    const body = (await req.json()) as { focusItemId?: unknown }
    if (body && typeof body.focusItemId === 'string' && body.focusItemId.trim()) {
      focusItemId = body.focusItemId.trim()
    }
  } catch {
    // Optional JSON body
  }

  const startedAt = Date.now()
  const state = await readStore()
  const dashboard = buildInventoryDashboard(state)

  const focusItem = focusItemId
    ? dashboard.items.find((i) => i.id === focusItemId)
    : undefined

  const flaggedItems = [
    ...(focusItem ? [focusItem] : []),
    ...dashboard.items.filter(
      (i) => i.id !== focusItem?.id && (i.health === 'CRITICAL' || i.health === 'AT_RISK'),
    ),
  ].slice(0, 6)

  const payloadItems = flaggedItems.map((i) => {
    const firstImpact = i.impactedByShipments[0]
    return {
      destinationBranch: i.hubName,
      dispatchFromHub: i.sourceHubName,
      productName: i.productName,
      isRecycledProduct: i.isRecycled,
      health: i.health,
      onHandReams: i.onHandReams,
      muDaily: i.muDaily,
      reorderPoint: i.reorderPoint,
      daysOfCoverEffective: i.daysOfCoverEffective,
      recommendedRestockReams: i.recommendedOrderReams,
      estimatedFreightCo2eKg: i.estimatedCo2Kg,
      disruptedShipment: firstImpact
        ? `${firstImpact.orderNumber} (${getStatusLabel(firstImpact.status)} at ${firstImpact.checkpoint} — do NOT order from this location)`
        : null,
    }
  })

  const { baseUrl, defaultModel } = getLlmConfig()
  const systemPrompt = [
    'You are the Dunder Mifflin Supply Chain Command operations copilot.',
    'Analyze the deterministic forecast JSON provided by the user.',
    'Return ONLY valid JSON with exact shape:',
    '{"headline": string, "priorities": [string, string, string], "sustainabilityNote": string}',
    'Strict rules:',
    '- Restocks are ALWAYS dispatched FROM dispatchFromHub TO destinationBranch for recommendedRestockReams reams. NEVER dispatch or order from a delayed/missing checkpoint location inside disruptedShipment.',
    '- estimatedFreightCo2eKg is the estimated transport freight emission (kg CO2e) of that restock trip — NEVER describe estimatedFreightCo2eKg as CO2 saved or reduced by recycled paper.',
    '- Reference ONLY the provided plain-English productName (e.g. Recycled A4 Paper, Heavy A3 Paper), destinationBranch, dispatchFromHub, #10X shipment numbers, and exact provided numbers.',
    '- NEVER invent SKUs, shipment numbers, or quantities, and NEVER recalculate stock or ROP.',
    '- Keep headline under 18 words, each of the 3 priorities under 18 words, and sustainabilityNote focused accurately on recycled stock share and freight CO2e impact.',
  ].join('\n')

  try {
    const llmRes = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model: defaultModel,
        temperature: 0.2,
        max_tokens: 280,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              demandSurgePercent: dashboard.simulation.demandSurgePercent,
              simulatedDayOffset: dashboard.simulation.simulatedDayOffset,
              criticalCount: dashboard.kpis.criticalCount,
              atRiskCount: dashboard.kpis.atRiskCount,
              recycledRecommendedSharePct: dashboard.kpis.recycledRecommendedSharePct,
              items: payloadItems,
            }),
          },
        ],
      }),
    })

    if (!llmRes.ok) {
      throw new Error(`LLM HTTP ${llmRes.status}`)
    }

    const llmData = (await llmRes.json()) as {
      model?: string
      choices?: Array<{ message?: { content?: string } }>
    }

    const rawContent = llmData?.choices?.[0]?.message?.content ?? ''
    const parsedBrief = parseBriefJson(rawContent)
    if (!parsedBrief) {
      throw new Error('LLM returned non-JSON or incomplete brief')
    }

    const actualModel =
      typeof llmData.model === 'string' && llmData.model.trim()
        ? llmData.model.split(/[\\/]/).pop() ?? llmData.model
        : defaultModel

    const payload: BriefResponsePayload = {
      source: 'local-llm',
      model: actualModel,
      latencyMs: Date.now() - startedAt,
      generatedAt: new Date().toISOString(),
      brief: parsedBrief,
    }
    return NextResponse.json(payload, { status: 200 })
  } catch {
    const payload: BriefResponsePayload = {
      source: 'rule-fallback',
      model: 'inventoryEngine-rules',
      latencyMs: Date.now() - startedAt,
      generatedAt: new Date().toISOString(),
      brief: buildRuleFallbackBrief(dashboard, focusItemId),
    }
    return NextResponse.json(payload, { status: 200 })
  }
}
