import { LINZ_LAYER, linzApi } from './util/upstream/download.js';

const linzResponse = await linzApi.generateExport(LINZ_LAYER);
console.info(`Requested dataset export #${linzResponse.id}`);
