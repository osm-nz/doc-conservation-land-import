import { createReadStream, createWriteStream, promises as fs } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as csv from 'fast-csv';
import type { Feature, Geometry } from 'geojson';
import { sourceDataDir, sourceDataFile } from './upstream/download.js';
import { PROTECT_CLASS, type ProtectClass } from './constants.js';
import { hash } from './upstream/object.js';
import { wktToGeoJson } from './upstream/wktToGeoJson.js';

export const ALL_TAGS = [
  'type',
  'boundary',
  'protection_title',
  'protection_title:wikidata',
  'protect_class',
  'operator',
  'operator:wikidata',
  'ref:linz:topo50_id',
  'ref:linz:napalis_id',
  'name',

  'check_date',
  'leisure',
  'noname',
  '/^not:/',
];

export interface RawRow {
  '\uFEFFWKT'?: string;
  WKT?: string;
  napalis_id: string;
  start_date: string;
  name: string;
  recorded_area: string;
  overlays: 'No' | 'Yes';
  type:
    | 'RESERVE'
    | 'NATIONAL_PARK'
    | 'WILDLIFE_AREA'
    | 'MARINE_AREA'
    | 'MARGINAL_STRIP'
    | 'CONSERVATION_AREA';
  legislation: string;
  section: string;
  reserve_purpose: string;
  ctrl_mg_vst: string;
}

export type Tags = Record<string, string>;
export type ParsedRow = Feature<Geometry, Tags>;

function processRow(row: RawRow): ParsedRow | undefined {
  const wkt = row['\uFEFFWKT'] || row.WKT;
  if (!wkt) {
    console.warn('no geometry', row.napalis_id);
    return undefined;
  }

  // TODO: can we do the data-preprocessing in golang?
  const geometry = wktToGeoJson(wkt, { shouldSimplify: true });

  if (!geometry) {
    console.warn('Skip feature with invalid geometry', row.napalis_id);
    return undefined;
  }

  // LINZ changed the format of this field. to avoid updating
  // all our constants, convert it back into the old format.
  const sectionNormalised = row.section
    .toUpperCase()
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .replaceAll(/\((.\))/g, ' $1')
    .replaceAll(/[^\d A-Z]/g, '')
    .replaceAll(/ +/g, ' ')
    .replaceAll(' ', '_') as ProtectClass;

  if (!(sectionNormalised in PROTECT_CLASS)) {
    console.warn(
      `No protect_class entry for “${row.section}” (“${sectionNormalised}”)`,
    );
  }

  // skip if we don't support this PROTECT_CLASS
  const protectClass = PROTECT_CLASS[sectionNormalised];
  if (!protectClass) return undefined;

  // skip any areas within larger conservation areas
  if (row.overlays === 'Yes') return undefined;

  // skip anything that's not maintained by DOC (e.g. a local council)
  if (row.ctrl_mg_vst && row.ctrl_mg_vst !== 'NULL') return undefined;

  const SKIP = new Set([
    'Marine Mammal Sanctuary',
    'Local Purpose Reserve', // TODO: reconsider
    'Marginal Strip',
  ]);
  if (SKIP.has(protectClass[0])) return undefined;

  const tags = {
    type: 'boundary',
    boundary: 'protected_area',
    protection_title: protectClass[0],
    'protection_title:wikidata': protectClass[1],
    protect_class: protectClass[2],

    ...(protectClass[1] === 'Q113576158' // 'local purpose reserve' is managed by the TA
      ? {}
      : {
          operator: 'Department of Conservation',
          'operator:wikidata': 'Q1191417',
        }),

    // we use a hash of the WKT geometry, so that the ID will change if
    // LINZ/DOC updates the geometry. The napalis_id will remain fixed.
    'ref:linz:topo50_id': hash(wkt),
    'ref:linz:napalis_id': row.napalis_id,
    name: row.name,
  };

  return {
    type: 'Feature',
    id: row.napalis_id,
    geometry,
    properties: tags,
  };
}

export const PROCESSED_DATA_FILE = join(sourceDataDir, 'source.geo.jsonl');

export async function preprocess() {
  console.time('preprocess');
  await fs.rm(PROCESSED_DATA_FILE, { force: true, recursive: true });

  let i = 0;
  await pipeline(
    createReadStream(sourceDataFile),

    csv.parse({ headers: true }),

    async function* processRows(rows) {
      for await (const row of rows) {
        const parsed = processRow(row);
        if (!parsed) continue;

        yield JSON.stringify(parsed);
        yield '\n';

        if (!(++i % 50)) process.stdout.write('.');
      }
    },

    createWriteStream(PROCESSED_DATA_FILE),
  );

  console.timeEnd('preprocess');
}
