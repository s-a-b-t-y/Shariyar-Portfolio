import 'dotenv/config';
import { syncPortfolioMedia } from '../lib/media/sync';

function main() {
  const report = syncPortfolioMedia();

  console.log('Portfolio Media Validation Summary');
  console.log(`- Media root: ${report.mediaRoot}`);
  console.log(`- Content root: ${report.contentRoot}`);
  console.log(`- Total valid media files: ${report.totalAssetsFound}`);
  console.log(`- Photography items: ${report.photographyCount}`);
  console.log(`- Published shoots: ${report.publishedShootsCount}`);
  console.log(`- Draft shoots: ${report.draftShootsCount}`);
  console.log(`- Collaborator logos: ${report.collaboratorsCount}`);
  console.log(`- Hero cover media: ${report.heroSelected ?? '(none)'}`);
  console.log(`- Main showreel: ${report.showreelSelected ?? '(none)'}`);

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
    'Media validation failed:',
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}
