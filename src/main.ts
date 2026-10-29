/* eslint-disable dot-notation */
import { type Config, type TagDiff, run } from '@osm-conflation-engine/cli';
import type { Geometry } from 'geojson';
import {
  ALL_TAGS,
  PROCESSED_DATA_FILE,
  type Tags,
  preprocess,
} from './util/preprocess.js';
import { downloadExport } from './util/upstream/download.js';
import { conflateTags, mergeTags } from './util/upstream/conflate-tags.js';

const config: Config = {
  $schema:
    'https://unpkg.com/@osm-conflation-engine/cli/dist/config.schema.json',
  metadata: {
    region: 'NZ',
    name: 'NZ Protected Areas',
    description:
      "Public Conservation Land in New Zealand, sourced from DOC & LINZ's joint NaPALIS system.",
    wiki_page: 'https://osm.wiki/DOC#Protected_Areas',
    license_waiver_url: 'https://osm.wiki/LINZ#Data_License',
  },
  source_data: {
    type: 'file',
    file: PROCESSED_DATA_FILE,
  },
  osm_data: {
    source: {
      type: 'pbf',
      pbf_filter: [
        [
          'boundary~protected_area',
          'leisure~park',
          'leisure~nature_reserve',
          'ref:linz:napalis_id',
        ].join(','),
      ],
      pbf_url:
        'https://osm-internal.download.geofabrik.de/australia-oceania/new-zealand-latest-internal.osm.pbf',
    },
    tags_to_keep: ALL_TAGS,
  },
  merge: {
    osm_key: 'ref:linz:napalis_id',
    dataset_column: 'ref:linz:napalis_id',
  },
};

function tagConflation(source: Tags, osm: Tags): TagDiff {
  const tagDiff = conflateTags(source, osm, {
    acceptExtraValuesInSemi: true,
    keysToRespect: ['name'],
    trivialKeys: ['ref:linz:topo50_id'],
    respectNotTags: true,
  });

  // multiple presets are allowed, so don't try to override this tag
  if (
    tagDiff['type'] === 'boundary' &&
    (osm['leisure'] === 'park' || osm['leisure'] === 'nature_reserve')
  ) {
    delete tagDiff['type'];
  }

  return tagDiff;
}

await downloadExport();
await preprocess();
await run<Geometry, Tags>(
  config,
  {
    // this is not really used, it's a low-volume import; mappers
    // can manually fix each case. Therefore, set the value to the
    // secondary foreign key (which is a hash of the geometry).
    getLocalKeyForOsm: (osm) => osm.tags?.['ref:linz:topo50_id'] || '',
    getLocalKeyForSource: (row) => row.properties['ref:linz:topo50_id'] || '',

    create({ source }) {
      return {
        selection: undefined, // ignore suggestions (it's a low-volume import; mappers can manually fix each case)
        diff: { tags: source.properties, geometry: source.geometry },
        group: source.properties['protection_title'],
      };
    },

    mergeOneToOne({ osm, source }) {
      return {
        diff: {
          tags: tagConflation(source.properties, osm.tags),
          geometry: undefined, // TODO:
        },
        group: source.properties['protection_title'],
      };
    },

    // mergeOneToMany and mergeManytoMany do not exist - should be
    // impossible, since these are all multipolygon boundaries

    mergeManyToOne({ osm, source }) {
      const merged = mergeTags(...source.map((s) => s.properties));
      return {
        diff: {
          tags: tagConflation(merged, osm.tags),
          geometry: undefined, // TODO: how to merge geometry? - generic helper from the geometry plugin?
        },
        group: merged['protection_title'],
      };
    },

    getChangesetTags() {
      return {
        changesetTags: {
          attribution: 'https://wiki.openstreetmap.org/wiki/Contributors#LINZ',
          created_by: 'LINZ Data Import 2.0.0',
          locale: 'en-NZ',
          source: 'https://wiki.osm.org/LINZ',
          comment: 'Import public conservation land from DOC/LINZ',
        },
      };
    },

    isImportUser(username) {
      return username.endsWith('_import') || username.endsWith('_linz');
    },
  },
  { use_cache: true },
);
