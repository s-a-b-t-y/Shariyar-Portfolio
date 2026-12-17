import 'dotenv/config';
import { syncPortfolioMedia } from '../lib/media/sync';

function main() {
  const report = syncPortfolioMedia();

  console.log('Portfolio Media Sync Summary');
  console.log(`- Database: ${report.databasePath}`);
  console.log(`- Media root: ${report.mediaRoot}`);
  console.log(`- Assets added: ${report.assetsAdded}`);
  console.log(`- Assets updated: ${report.assetsUpdated}`);
  console.log(`- Assets unchanged: ${report.assetsUnchanged}`);
  console.log(`- Assets marked unavailable: ${report.assetsMarkedUnavailable}`);
  console.log(`- Shoots upserted: ${report.shootsUpserted}`);

  if (report.awaitingMetadataShoots.length > 0) {
    console.log('\nShoot directories awaiting metadata (content/shoots/<slug>.json):');
    for (const slug of report.awaitingMetadataShoots) {
      console.log(`  - ${slug}`);
    }
  }

  if (report.invalidShootDirectories.length > 0) {
    console.log('\nSkipped invalid shoot directory names:');
    for (const dir of report.invalidShootDirectories) {
      console.log(`  - ${dir}`);
    }
  }

  if (report.unsupportedFiles.length > 0) {
    console.log('\nUnsupported files skipped:');
    for (const item of report.unsupportedFiles) {
      console.log(`  - ${item.path} (${item.reason})`);
    }
  }

  if (report.warnings.length > 0) {
    console.log('\nWarnings:');
    for (const warning of report.warnings) {
      console.log(`  - ${warning}`);
    }
  }
}

try {
  main();
} catch (error) {
  console.error(
    'Media sync failed (no partial database changes committed):',
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}
