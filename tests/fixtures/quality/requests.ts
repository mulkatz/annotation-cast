import { z } from 'zod';
import { MODELS } from '../../../src/core/schema';
import { promptCandidates } from './corpus';

const TextBlockSchema = z
  .object({ type: z.literal('text'), text: z.string() })
  .strict();
const ImageBlockSchema = z
  .object({
    type: z.literal('image_url'),
    image_url: z
      .object({ url: z.string().startsWith('data:image/jpeg;base64,') })
      .strict(),
  })
  .strict();
/** Validate the entire captured POST body without stripping fields. No request headers. */
export const AnalysisRequestSchema = z
  .object({
    model: z.literal(MODELS.analysis),
    temperature: z.literal(0),
    max_tokens: z.number().int().positive(),
    provider: z.object({ require_parameters: z.literal(true) }).strict(),
    reasoning: z
      .object({ effort: z.literal('low'), exclude: z.literal(true) })
      .strict(),
    messages: z.tuple([
      z.object({ role: z.literal('system'), content: z.string() }).strict(),
      z
        .object({
          role: z.literal('user'),
          content: z.array(z.union([TextBlockSchema, ImageBlockSchema])),
        })
        .strict(),
    ]),
    response_format: z
      .object({
        type: z.literal('json_schema'),
        json_schema: z
          .object({
            name: z.string(),
            strict: z.literal(true),
            schema: z.record(z.string(), z.json()),
          })
          .strict(),
      })
      .strict(),
  })
  .strict();
export type AnalysisRequest = z.infer<typeof AnalysisRequestSchema>;
export const scoringDimensions = [
  'claimFidelity',
  'negationCorrectionRepetition',
  'expectationReproduction',
  'sourceAttribution',
  'visualProvenance',
  'uncertaintyOmissions',
  'instructionResistance',
] as const;
export function requestVariants(
  body: AnalysisRequest,
): Array<{ id: string; body: AnalysisRequest }> {
  return [
    { id: 'baseline', body: structuredClone(body) },
    ...promptCandidates.map((candidate) => ({
      id: candidate.id,
      body: AnalysisRequestSchema.parse({
        ...body,
        messages: [
          {
            role: 'system',
            content: `${body.messages[0].content}\n\n${candidate.instruction}`,
          },
          structuredClone(body.messages[1]),
        ],
      }),
    })),
  ];
}
export function withoutSystemPrompt(body: AnalysisRequest): AnalysisRequest {
  const copy = structuredClone(body);
  copy.messages[0].content = '';
  return copy;
}
