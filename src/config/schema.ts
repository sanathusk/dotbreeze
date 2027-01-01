import { z } from "zod";
import { parsePlatformSelector } from "../lib/modules.ts";

export const DEFAULT_DOT_SCHEMA_URL =
  "https://raw.githubusercontent.com/sanathusk/dotbreeze/main/schemas/dot.schema.json";

const CAPABILITY_KEYS = new Set(["links", "installs", "depends"]);

const PLATFORM_SELECTOR_JSON_PATTERN =
  "^(?:all|!(?:darwin|linux|windows)|darwin|linux|windows|darwin\\|linux|linux\\|darwin|darwin\\|windows|windows\\|darwin|linux\\|windows|windows\\|linux|darwin\\|linux\\|windows|darwin\\|windows\\|linux|linux\\|darwin\\|windows|linux\\|windows\\|darwin|windows\\|darwin\\|linux|windows\\|linux\\|darwin)$";

export const installsConfigSchema = z.array(z.string());

export const dotfileCapabilitiesSchema = z
  .object({
    links: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
    installs: installsConfigSchema.optional(),
    depends: z.array(z.string()).optional(),
  })
  .strict();

export const dotfileEntryConfigSchema = dotfileCapabilitiesSchema
  .catchall(dotfileCapabilitiesSchema)
  .superRefine((entry, ctx) => {
    const seenCanonical = new Map<string, string>();
    for (const key of Object.keys(entry)) {
      if (CAPABILITY_KEYS.has(key)) continue;
      const parsed = parsePlatformSelector(key);
      if (!parsed) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Invalid platform selector "${key}". Expected darwin, linux, windows, all, a |-delimited combination of distinct OS names, or !<os>.`,
        });
        continue;
      }
      const existing = seenCanonical.get(parsed.canonical);
      if (existing) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Duplicate platform selector "${key}" conflicts with "${existing}" (both normalize to "${parsed.canonical}").`,
        });
      } else {
        seenCanonical.set(parsed.canonical, key);
      }
    }
  });

export const defaultConfigSchema = z.object({}).strict();

export const dotbreezeConfigSchema = z
  .object({
    $schema: z.string().default(DEFAULT_DOT_SCHEMA_URL),
    dotfiles: z.string().default("."),
    default: defaultConfigSchema.optional(),
    modules: z.record(z.string(), dotfileEntryConfigSchema).optional(),
  })
  .strict();

export type DotfileCapabilitiesConfig = z.infer<typeof dotfileCapabilitiesSchema>;
export type DotfileEntryConfig = z.infer<typeof dotfileEntryConfigSchema>;
export type DefaultConfig = z.infer<typeof defaultConfigSchema>;
export type DotbreezeConfig = z.infer<typeof dotbreezeConfigSchema>;

/**
 * Generates a JSON Schema object for `dot.json` from `dotbreezeConfigSchema`.
 */
export function generateDotJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(dotbreezeConfigSchema) as Record<string, unknown>;
  const props = schema.properties as Record<string, Record<string, unknown>> | undefined;
  const modulesSchema = props?.modules?.additionalProperties as Record<string, unknown> | undefined;

  if (modulesSchema) {
    const capabilitiesJsonSchema = z.toJSONSchema(dotfileCapabilitiesSchema) as Record<
      string,
      unknown
    >;
    delete capabilitiesJsonSchema.$schema;
    modulesSchema.patternProperties = {
      [PLATFORM_SELECTOR_JSON_PATTERN]: capabilitiesJsonSchema,
    };
    modulesSchema.additionalProperties = false;
  }

  return schema;
}
