import { join } from 'node:path';
import { Koordinates } from 'koordinates-api';

export const linzApi = new Koordinates({
  host: 'https://data.linz.govt.nz',
  // eslint-disable-next-line dot-notation
  apiKey: process.env['LINZ_API_KEY']!,
});

export const LINZ_LAYER = 53564;
export const LINZ_LAYER_NAME_SUBSTR = 'protected-areas';

export const sourceDataDir = join(import.meta.dirname, '../../tmp');
export const sourceDataFile = join(sourceDataDir, 'source.csv');

export async function downloadExport() {
  await linzApi.downloadAndExtractCSV({
    layerNameSubstr: LINZ_LAYER_NAME_SUBSTR,
    outputFile: sourceDataFile,
  });
}
