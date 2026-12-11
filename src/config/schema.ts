import { z } from "zod";

export const DEFAULT_DOT_SCHEMA_URL =
  "https://raw.githubusercontent.com/sanathusk/dotbreeze/main/schemas/dot.schema.json";

export const installsConfigSchema = z.array(z.string());

export const dotfileCapabilitiesSchema = z
  .object({
    links: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
    installs: installsConfigSchema.optional(),
    depends: z.array(z.string()).optional(),
  })
  .strict();

export const dotfileEntryConfigSchema = dotfileCapabilitiesSchema
  .extend({
    windows: dotfileCapabilitiesSchema.optional(),
    linux: dotfileCapabilitiesSchema.optional(),
    darwin: dotfileCapabilitiesSchema.optional(),
    all: dotfileCapabilitiesSchema.optional(),
  })
  .strict();

export const defaultConfigSchema = z.object({}).strict();

export const dotbreezeConfigSchema = z
  .object({
    $schema: z.string().default(DEFAULT_DOT_SCHEMA_URL),
    dotfiles: z.string().default("."),
    default: defaultConfigSchema.optional(),
    modules: z.record(z.string(), dotfileEntryConfigSchema).optional(),
  })
  .strict();

export type DotfileEntryConfig = z.infer<typeof dotfileEntryConfigSchema>;
export type DefaultConfig = z.infer<typeof defaultConfigSchema>;
export type DotbreezeConfig = z.infer<typeof dotbreezeConfigSchema>;

/**
 * Generates a JSON Schema object for `dot.json` from `dotbreezeConfigSchema`.
 */
export function generateDotJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(dotbreezeConfigSchema) as Record<string, unknown>;
}
