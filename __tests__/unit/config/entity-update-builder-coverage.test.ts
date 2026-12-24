/**
 * GUARD (F1): every user-editable field must round-trip through the entity's
 * update-payload builder. The generic PUT handler only writes fields the
 * builder lists (`createUpdatePayloadBuilder([{ from: '…' }, …])`), so a field
 * that's in the form AND the Zod schema but MISSING from the builder is silently
 * dropped on edit — exactly the `show_on_profile` bug (fixed 2026-07-13).
 *
 * Complements the form↔schema guard (entity-form-schema-drift.test.ts): that one
 * catches "form field absent from schema"; this one catches "editable field
 * absent from the update builder".
 *
 * Editable field := a name that is BOTH a form field (config.fieldGroups) AND a
 * key in the entity's Zod schema. Such a field must appear in the update builder
 * or in EXCEPTIONS below (fields persisted by a separate mechanism).
 */
import * as fs from 'fs';
import * as path from 'path';
import { getEntityConfig } from '@/config/entity-configs/get-config';
import { coverFieldMapping } from '@/lib/entities/cover';
import { ENTITY_REGISTRY, ENTITY_TYPES, type EntityType } from '@/config/entity-registry';

/**
 * Editable fields intentionally NOT in the standard update-payload builder,
 * because a dedicated code path persists them. Each entry is a deliberate
 * decision, not an oversight — add here only with a reason.
 */
const EXCEPTIONS: Partial<Record<EntityType, string[]>> = {};

/**
 * Types whose edit does not go through createUpdatePayloadBuilder, and why.
 * Named here, so a type that stops being checked is a decision: this guard
 * looked at nothing for months and stayed green.
 */
const OWN_UPDATE_PATH: Partial<Record<EntityType, string>> = {
  wallet: 'no entity form; wallets have their own screens',
  group: 'edited by slug through the groups service',
  research: 'PUT writes the parsed update schema as it is',
  document: 'PUT writes the parsed update schema as it is',
};

/** Zod 4 wrappers, as in entity-form-schema-drift.test.ts. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function unwrap(schema: any): any {
  let s = schema;
  const seen = new Set();
  while (s?._zod?.def && !seen.has(s)) {
    seen.add(s);
    const def = s._zod.def;
    if (def.type === 'pipe') s = def.in;
    else if (['optional', 'nullable', 'default', 'readonly', 'catch'].includes(def.type))
      s = def.innerType;
    else break;
  }
  return s;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function schemaKeys(schema: any): Set<string> {
  const def = unwrap(schema)?._zod?.def;
  return new Set(def?.type === 'object' ? Object.keys(def.shape ?? {}) : []);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function formFields(config: any): string[] {
  const out: string[] = [];
  for (const g of config.fieldGroups ?? []) {
    for (const f of g.fields ?? []) {
      if (f && typeof f.name === 'string') out.push(f.name);
    }
  }
  return out;
}

/** The files that may hold the builder: the route, or a module it shares. */
function builderSource(type: EntityType): string {
  const dir = ENTITY_REGISTRY[type].apiEndpoint.replace('/api/', '');
  const read = (file: string) => {
    const full = path.join(process.cwd(), file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
  };
  return [
    read(`src/app/api/${dir}/[id]/route.ts`),
    read(`src/domain/${dir}/update-payload.ts`),
  ].join('\n');
}

/** Extract the field names a `createUpdatePayloadBuilder([...])` covers. */
function builderFields(type: EntityType, source: string): Set<string> {
  const fields = new Set<string>();
  // ...coverFieldMapping('x') names its column in the cover registry.
  if (source.includes(`coverFieldMapping('${type}')`)) {
    for (const { from } of coverFieldMapping(type)) fields.add(from);
  }
  // { from: 'x' }
  for (const m of source.matchAll(/from:\s*['"]([a-z0-9_]+)['"]/gi)) fields.add(m[1]);
  // commonFieldMappings.uuidField('x') / dateField / arrayField / urlField(...)
  for (const m of source.matchAll(/commonFieldMappings\.\w+\(\s*['"]([a-z0-9_]+)['"]/gi))
    fields.add(m[1]);
  return fields;
}

describe('GUARD: editable field ↔ update-builder coverage', () => {
  const offenders: Record<string, string[]> = {};

  it('every editable field is covered by the entity update builder', () => {
    const report: string[] = [];
    for (const type of ENTITY_TYPES as readonly EntityType[]) {
      const source = builderSource(type);
      if (OWN_UPDATE_PATH[type]) {
        // The reason stops being true the day it gets a builder.
        expect({ type, builder: source.includes('createUpdatePayloadBuilder(') }).toEqual({
          type,
          builder: false,
        });
        continue;
      }
      const config = getEntityConfig(type);
      expect({ type, builder: source.includes('createUpdatePayloadBuilder(') }).toEqual({
        type,
        builder: true,
      });
      const keys = schemaKeys(config?.validationSchema);
      const editable = formFields(config).filter(n => keys.has(n));
      expect({ type, looked: editable.length > 0 }).toEqual({ type, looked: true });
      const covered = builderFields(type, source);
      const allowed = new Set(EXCEPTIONS[type] ?? []);
      const missing = editable.filter(n => !covered.has(n) && !allowed.has(n));

      report.push(
        `[${type}] editable=${editable.length} builder-covered=${covered.size}` +
          (missing.length ? ` ❌ MISSING: ${missing.join(', ')}` : ' ✅')
      );
      if (missing.length) offenders[type] = missing;
    }
    // eslint-disable-next-line no-console
    console.log('\n=== UPDATE-BUILDER COVERAGE ===\n' + report.join('\n') + '\n');
    expect(offenders).toEqual({});
  });
});
