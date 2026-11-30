import { promises as fs } from 'node:fs';
import { join, parse } from 'node:path';
import { Koordinates } from 'koordinates-api';
import Unzip from 'adm-zip';

const ENV_VAR = 'LINZ_API_KEY';

export const linzApi = new Koordinates({
  host: 'https://data.linz.govt.nz',
  apiKey: process.env[ENV_VAR]!,
});

export const LINZ_LAYER = 53564;
export const LINZ_LAYER_NAME_SUBSTR = 'protected-areas';

export const sourceDataDir = join(import.meta.dirname, '../../../tmp');
export const sourceDataFile = join(sourceDataDir, 'source.csv');

export async function downloadExport() {
  console.info('Starting download…');
  const outputFile = parse(sourceDataFile);
  await fs.mkdir(outputFile.dir, { recursive: true });

  const allExports = await linzApi.listExports();
  const recentExports = allExports
    .filter(
      (item) =>
        item.created_at &&
        item.state !== 'gone' &&
        item.state !== 'cancelled' &&
        item.name.includes(LINZ_LAYER_NAME_SUBSTR),
    )
    .toSorted((a, b) => +new Date(b.created_at!) - +new Date(a.created_at!));

  const mostRecent = recentExports[0];
  if (!mostRecent) {
    throw new Error('No recent exports found.');
  }

  console.info(
    `\tMost recent export is #${mostRecent.id}, created at ${mostRecent.created_at}`,
  );

  if (!mostRecent.download_url) {
    throw new Error('Export has no download_url yet');
  }

  console.info(`\tDownloading from ${mostRecent.download_url} …`);

  const tempFilePath = await linzApi.downloadExport(mostRecent.download_url);
  console.info(`\tSaved to ${tempFilePath}`);

  const zip = new Unzip(tempFilePath);
  const zipEntries = zip.getEntries();

  const csvFile = zipEntries.find((file) => file.entryName.endsWith('.csv'));

  if (!csvFile) {
    throw new Error('No csv file in zip');
  }

  console.info(`\tExtracting ${csvFile.entryName}…`);

  zip.extractEntryTo(
    csvFile.entryName,
    outputFile.dir,
    /* maintainEntryPath */ false,
    /* overwrite */ true,
    /* keepOriginalPermission */ undefined,
    outputFile.base,
  );

  console.info('\tDeleting temp file…');
  await fs.rm(tempFilePath, { force: true });

  console.info('\tDone!');
}
